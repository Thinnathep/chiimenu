/**
 * Edge-Compatible Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256)
 * Built exclusively on Web Crypto API (crypto.subtle) and standard fetch()
 * so it executes reliably on Cloudflare Pages / Workers without Node.js modules.
 */

export interface EdgePushSubscription {
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
}

export interface VapidDetails {
  subject: string
  publicKey: string
  privateKey: string
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i)
  }
  return bytes
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const totalLength = arrays.reduce((acc, arr) => acc + arr.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const arr of arrays) {
    result.set(arr, offset)
    offset += arr.length
  }
  return result
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, data as unknown as BufferSource)
  return new Uint8Array(sig)
}

async function hkdfExtractAndExpand(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const prk = await hmacSha256(salt.length ? salt : new Uint8Array(32), ikm)
  const infoWithCounter = concatBytes(info, new Uint8Array([1]))
  const okm = await hmacSha256(prk, infoWithCounter)
  return okm.slice(0, length)
}

async function createVapidJwt(audience: string, vapid: VapidDetails): Promise<string> {
  const encoder = new TextEncoder()
  const header = { typ: 'JWT', alg: 'ES256' }
  const nowSec = Math.floor(Date.now() / 1000)
  const payload = {
    aud: audience,
    exp: nowSec + 12 * 3600,
    sub: vapid.subject
  }

  const encodedHeader = uint8ArrayToBase64Url(encoder.encode(JSON.stringify(header)))
  const encodedPayload = uint8ArrayToBase64Url(encoder.encode(JSON.stringify(payload)))
  const signingInput = `${encodedHeader}.${encodedPayload}`

  const pubBytes = base64UrlToUint8Array(vapid.publicKey)
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid uncompressed VAPID public key')
  }
  const x = uint8ArrayToBase64Url(pubBytes.slice(1, 33))
  const y = uint8ArrayToBase64Url(pubBytes.slice(33, 65))
  const d = uint8ArrayToBase64Url(base64UrlToUint8Array(vapid.privateKey))

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
      ext: true
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )

  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    encoder.encode(signingInput)
  )

  const encodedSig = uint8ArrayToBase64Url(new Uint8Array(signatureBuffer))
  return `${signingInput}.${encodedSig}`
}

async function encryptPayloadAes128Gcm(
  payloadText: string,
  p256dhBase64Url: string,
  authBase64Url: string
): Promise<Uint8Array> {
  const encoder = new TextEncoder()
  const uaPublicBytes = base64UrlToUint8Array(p256dhBase64Url)
  const authSecret = base64UrlToUint8Array(authBase64Url)

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes as unknown as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  )

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )

  const asPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey))
  const sharedSecretBuffer = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256
  )
  const ecdhSecret = new Uint8Array(sharedSecretBuffer)

  // RFC 8291 Section 3.3: IKM via HKDF over auth_secret
  const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), uaPublicBytes, asPublicRaw)
  const ikm = await hkdfExtractAndExpand(authSecret, ecdhSecret, keyInfo, 32)

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cekInfo = encoder.encode('Content-Encoding: aes128gcm\0')
  const nonceInfo = encoder.encode('Content-Encoding: nonce\0')

  const cekBytes = await hkdfExtractAndExpand(salt, ikm, cekInfo, 16)
  const nonceBytes = await hkdfExtractAndExpand(salt, ikm, nonceInfo, 12)

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cekBytes as unknown as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  )

  // Single-record delimiter 0x02
  const plaintext = concatBytes(encoder.encode(payloadText), new Uint8Array([2]))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBytes as unknown as BufferSource },
      aesKey,
      plaintext as unknown as BufferSource
    )
  )

  // aes128gcm header: salt (16) || rs (4, uint32be = 4096) || idlen (1 = 65) || keyid (65 = asPublicRaw)
  const rsBytes = new Uint8Array([0x00, 0x00, 0x10, 0x00])
  const idLenByte = new Uint8Array([asPublicRaw.length])
  return concatBytes(salt, rsBytes, idLenByte, asPublicRaw, ciphertext)
}

export async function sendEdgeWebPush(
  sub: EdgePushSubscription,
  payloadText: string,
  vapid: VapidDetails,
  options: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high' } = {}
): Promise<{ statusCode: number }> {
  const endpointUrl = new URL(sub.endpoint)
  const audience = `${endpointUrl.protocol}//${endpointUrl.host}`
  const jwt = await createVapidJwt(audience, vapid)
  const bodyBytes = await encryptPayloadAes128Gcm(payloadText, sub.keys.p256dh, sub.keys.auth)

  const response = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      'TTL': String(options.ttl ?? 3600),
      'Urgency': options.urgency ?? 'high',
      'Authorization': `vapid t=${jwt}, k=${vapid.publicKey}`
    },
    body: bodyBytes as unknown as BodyInit
  })

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    const err: any = new Error(`Web Push failed with HTTP ${response.status}`)
    err.statusCode = response.status
    err.body = errBody
    throw err
  }

  return { statusCode: response.status }
}

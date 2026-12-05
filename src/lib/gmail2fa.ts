import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  User,
} from 'firebase/auth';
import {
  getGmailAccessToken,
  googleProvider,
  setGmailAccessToken,
} from './firebase';

export function generateOtpCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const num = 100000 + (bytes[0] % 900000);
  return String(num);
}

export async function hashOtpCode(uid: string, code: string): Promise<string> {
  const normalized = `${uid}:${code.trim()}`;
  const encoded = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function acquireGmailAccessToken(currentUser: User): Promise<string> {
  const hasGoogle = currentUser.providerData.some(
    (p) => p.providerId === 'google.com'
  );
  const result = hasGoogle
    ? await reauthenticateWithPopup(currentUser, googleProvider)
    : await linkWithPopup(currentUser, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error(
      'Google authorization succeeded, but Gmail send permission was not granted. Please allow Gmail send access when prompted.'
    );
  }
  setGmailAccessToken(token);
  return token;
}

async function postGmailMessage(accessToken: string, rawEmail: string): Promise<Response> {
  return fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: toBase64Url(rawEmail),
    }),
  });
}

export async function sendGmailTwoFactorCode(params: {
  currentUser: User;
  toEmail: string;
  code: string;
  pharmacyName: string;
  purpose: 'enable' | 'login';
}): Promise<void> {
  const { currentUser, toEmail, code, pharmacyName, purpose } = params;

  const subject =
    purpose === 'enable'
      ? `${pharmacyName} — Enable Two-Factor Authentication Code: ${code}`
      : `${pharmacyName} — Login Verification Code: ${code}`;

  const bodyLines = [
    `${pharmacyName} Security Verification`,
    '',
    purpose === 'enable'
      ? 'You requested to enable Two-Factor Authentication (2FA) on your pharmacy account.'
      : 'Use this verification code to unlock your pharmacy workspace after signing in:',
    '',
    `Your 6-digit verification code: ${code}`,
    '',
    'This code expires in 10 minutes. Do not share this code with anyone.',
    '',
    `Account: ${toEmail}`,
  ];

  const rawEmail = [
    `From: ${toEmail}`,
    `To: ${toEmail}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyLines.join('\r\n'),
  ].join('\r\n');

  let token = getGmailAccessToken();
  if (!token) {
    token = await acquireGmailAccessToken(currentUser);
  }

  let res = await postGmailMessage(token, rawEmail);

  if (res.status === 401 || res.status === 403) {
    token = await acquireGmailAccessToken(currentUser);
    res = await postGmailMessage(token, rawEmail);
  }

  if (!res.ok) {
    let detail = `Gmail API responded with ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(`Unable to send verification email via Gmail: ${detail}`);
  }
}

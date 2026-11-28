import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase configuration is missing or contains placeholder projectId.');
  }
  cachedConfig = parsed;
  return parsed;
}

export function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  const config = loadFirebaseAppletConfig();
  return initializeApp({
    projectId: config.projectId,
  });
}

export function getAdminFirestoreDb(): Firestore {
  const app = getFirebaseAdminApp();
  const config = loadFirebaseAppletConfig();
  if (config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)') {
    return getFirestore(app, config.firestoreDatabaseId);
  }
  return getFirestore(app);
}

export interface VerifiedCallerToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  signInProvider?: string;
  rawToken: string;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedCallerToken> {
  const app = getFirebaseAdminApp();
  const decoded: DecodedIdToken = await getAuth(app).verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email,
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
    signInProvider: decoded.firebase?.sign_in_provider,
    rawToken: idToken,
  };
}

export type TokenVerifier = (idToken: string) => Promise<VerifiedCallerToken>;

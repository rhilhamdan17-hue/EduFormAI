import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type { GoogleUserProfile } from "../types/question";

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive",
];

export const COMPATIBLE_DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/drive.file",
];

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

void testConnection();

function createGoogleProvider(
  forceConsent = false,
  compatibleDriveOnly = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const scopes = compatibleDriveOnly ? COMPATIBLE_DRIVE_SCOPES : WORKSPACE_SCOPES;
  for (const scope of scopes) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: forceConsent ? "select_account consent" : "select_account consent",
    include_granted_scopes: "true",
  });
  return provider;
}

// Strict in-memory token storage (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

function mapUserProfile(user: User): GoogleUserProfile {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || "Pengguna Google",
    email: user.email || "",
    emailVerified: Boolean(user.emailVerified),
    photoURL: user.photoURL || null,
  };
}

export function subscribeGoogleAuth(
  onSignedIn: (profile: GoogleUserProfile, hasToken: boolean) => void,
  onSignedOut: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onSignedIn(mapUserProfile(user), Boolean(cachedAccessToken));
    } else {
      cachedAccessToken = null;
      onSignedOut();
    }
  });
}

export async function signInWithGoogle(
  forceConsent = false,
  compatibleDriveOnly = false
): Promise<{ profile: GoogleUserProfile; accessToken: string }> {
  isSigningIn = true;
  try {
    const provider = createGoogleProvider(forceConsent, compatibleDriveOnly);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error(
        "Token akses Google Forms & Drive tidak diterima dari proses login. Silakan coba login ulang dan setujui semua izin."
      );
    }
    cachedAccessToken = accessToken;
    return {
      profile: mapUserProfile(result.user),
      accessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}

export function isAuthInProgress(): boolean {
  return isSigningIn;
}

export async function logoutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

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
  requestWorkspaceScopes = false,
  compatibleDriveOnly = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (requestWorkspaceScopes) {
    const scopes = compatibleDriveOnly
      ? COMPATIBLE_DRIVE_SCOPES
      : WORKSPACE_SCOPES;
    for (const scope of scopes) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({
      prompt: "select_account consent",
      include_granted_scopes: "true",
    });
  } else {
    provider.setCustomParameters({
      prompt: "select_account",
    });
  }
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

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export class GoogleAuthError extends Error {
  code: string;
  hostname?: string;
  projectId?: string;

  constructor(
    message: string,
    code = "auth/unknown",
    hostname?: string,
    projectId?: string
  ) {
    super(message);
    this.name = "GoogleAuthError";
    this.code = code;
    this.hostname = hostname;
    this.projectId = projectId;
  }
}

export async function signInWithGoogle(
  requestWorkspaceScopes = false,
  compatibleDriveOnly = false
): Promise<{ profile: GoogleUserProfile; accessToken: string | null }> {
  isSigningIn = true;
  try {
    const provider = createGoogleProvider(
      requestWorkspaceScopes,
      compatibleDriveOnly
    );
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = requestWorkspaceScopes
      ? credential?.accessToken || null
      : null;

    if (requestWorkspaceScopes && !accessToken) {
      throw new GoogleAuthError(
        "Token akses Google Forms & Drive tidak diterima dari proses login. Silakan coba login ulang dan setujui semua izin.",
        "auth/missing-access-token"
      );
    }

    if (accessToken) {
      cachedAccessToken = accessToken;
    }

    return {
      profile: mapUserProfile(result.user),
      accessToken,
    };
  } catch (err) {
    if (err instanceof GoogleAuthError) {
      throw err;
    }
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code || "")
        : "";
    const rawMessage = err instanceof Error ? err.message : String(err || "");
    const lowerMessage = rawMessage.toLowerCase();
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "";

    if (code === "auth/unauthorized-domain") {
      throw new GoogleAuthError(
        `Domain "${hostname}" belum didaftarkan di Firebase Authentication (Authorized domains). Tambahkan domain tersebut di Firebase Console lalu coba login lagi.`,
        "auth/unauthorized-domain",
        hostname,
        FIREBASE_PROJECT_ID
      );
    }
    if (
      lowerMessage.includes("access_denied") ||
      lowerMessage.includes("verifikasi") ||
      lowerMessage.includes("verification") ||
      code === "auth/operation-not-allowed"
    ) {
      throw new GoogleAuthError(
        "Login akun Google lain diblokir karena OAuth consent screen di Google Cloud masih berstatus Testing / belum dipublikasikan. Admin perlu klik Publish App atau menambahkan email guru ke Test Users di Google Cloud Console.",
        "auth/oauth-consent-blocked",
        hostname,
        FIREBASE_PROJECT_ID
      );
    }
    if (code === "auth/popup-blocked") {
      throw new GoogleAuthError(
        "Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba lagi.",
        code
      );
    }
    if (
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request"
    ) {
      throw new GoogleAuthError(
        "Proses login dibatalkan sebelum selesai. Silakan klik Login dengan Google lagi.",
        code
      );
    }
    throw err;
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

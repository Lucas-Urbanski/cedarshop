import { getApp, getApps, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  doc,
  connectFirestoreEmulator,
  getFirestore,
  setDoc,
} from "firebase/firestore";
import {
  connectFunctionsEmulator,
  getFunctions,
} from "firebase/functions";

const useFirebaseEmulators =
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
const firebaseConfig = {
  apiKey: useFirebaseEmulators
    ? "demo-api-key"
    : "AIzaSyCOjp11Q38wtRZq0o_fe2n3otZvAxoQgr4",
  authDomain: "cedarshoplms.firebaseapp.com",
  projectId: useFirebaseEmulators ? "demo-cedarshop" : "cedarshoplms",
  storageBucket: "cedarshoplms.firebasestorage.app",
  messagingSenderId: "281111715337",
  appId: "1:281111715337:web:59d743a0e415101ff122d8",
  measurementId: "G-NY3LW3F7P9",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app);

if (useFirebaseEmulators && typeof window !== "undefined") {
  const host =
    process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(
      "Firebase emulators may only be configured with a local host.",
    );
  }

  const authPort = Number(
    process.env.NEXT_PUBLIC_AUTH_EMULATOR_PORT ?? "9098",
  );
  const firestorePort = Number(
    process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT ?? "8089",
  );
  const functionsPort = Number(
    process.env.NEXT_PUBLIC_FUNCTIONS_EMULATOR_PORT ?? "5001",
  );
  if (
    !Number.isInteger(authPort) ||
    authPort < 1 ||
    authPort > 65535 ||
    !Number.isInteger(firestorePort) ||
    firestorePort < 1 ||
    firestorePort > 65535 ||
    !Number.isInteger(functionsPort) ||
    functionsPort < 1 ||
    functionsPort > 65535
  ) {
    throw new Error("Firebase emulator ports must be valid TCP ports.");
  }

  connectAuthEmulator(
    auth,
    `http://${host}:${authPort}`,
    { disableWarnings: true },
  );
  connectFirestoreEmulator(db, host, firestorePort);
  connectFunctionsEmulator(functions, host, functionsPort);
}

function getPermissionMessage(error: unknown, context: string) {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "";

  if (code === "permission-denied") {
    return `${context} failed. Please try again.`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "The request could not be completed.";
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const { user } = await signInWithPopup(auth, provider).catch(
    (error: unknown) => {
      throw new Error(getPermissionMessage(error, "Google sign-in"));
    },
  );

  return user;
}

export async function registerShopUser(
  email: string,
  password: string,
  fullName: string,
) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);

  try {
    await sendEmailVerification(user);
    await updateProfile(user, { displayName: fullName });
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      email: user.email,
      fullName,
      role: "customer",
      authorized: false,
      createdAt: new Date(),
      shippingAddress: {
        street: "",
        city: "",
        postalCode: "",
      },
    });
  } catch (error: unknown) {
    throw new Error(getPermissionMessage(error, "Account setup"));
  } finally {
    await signOut(auth);
  }

  return user;
}

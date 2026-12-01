import { useCallback, useEffect, useRef, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import {
  GoogleAuthProvider,
  getRedirectResult,
  linkWithCredential,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithRedirect,
  signOut,
  type OAuthCredential,
  type User,
} from 'firebase/auth';
import { adminLoginEmail, firebaseAuth, verifyPortalAdmin } from '../firebase';

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

interface UsePortalAuthOptions {
  onAuthenticated: (user: User) => void;
  onSignedOut: () => void;
}

export function usePortalAuth({ onAuthenticated, onSignedOut }: UsePortalAuthOptions) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [adminUsername, setAdminUsername] = useState('aptadmin');
  const [loginBusy, setLoginBusy] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [loginError, setLoginError] = useState('');
  const pendingGoogleCredential = useRef<OAuthCredential | null>(null);
  const authInitializationRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onSignedOutRef = useRef(onSignedOut);

  useEffect(() => {
    onAuthenticatedRef.current = onAuthenticated;
  }, [onAuthenticated]);

  useEffect(() => {
    onSignedOutRef.current = onSignedOut;
  }, [onSignedOut]);

  const completeAuthentication = useCallback((user: User): Promise<void> => {
    const activeInitialization = authInitializationRef.current;
    if (activeInitialization?.uid === user.uid) return activeInitialization.promise;

    const promise = (async () => {
      if (user.email?.toLowerCase() !== adminLoginEmail?.toLowerCase()) {
        throw new Error(`Use the Google account configured for ${adminLoginEmail}.`);
      }
      const session = await verifyPortalAdmin(user);
      setAdminUsername(session.username);
      setAuthUser(user);
      setAuthChecking(false);
      onAuthenticatedRef.current(user);
    })().catch((error: unknown) => {
      if (authInitializationRef.current?.uid === user.uid) {
        authInitializationRef.current = null;
      }
      throw error;
    });

    authInitializationRef.current = { uid: user.uid, promise };
    return promise;
  }, []);

  useEffect(() => {
    const auth = firebaseAuth;
    if (!auth) return;
    void getRedirectResult(auth).catch((error: unknown) => {
      const pendingCredential =
        error instanceof FirebaseError ? GoogleAuthProvider.credentialFromError(error) : null;
      if (
        error instanceof FirebaseError &&
        error.code === 'auth/account-exists-with-different-credential' &&
        pendingCredential
      ) {
        pendingGoogleCredential.current = pendingCredential;
        setLoginError(
          'This account already uses password sign-in. Enter its password and choose “Sign In Securely” once to link Google.'
        );
      } else {
        setLoginError(messageFrom(error));
      }
    });
  }, []);

  useEffect(() => {
    const auth = firebaseAuth;
    if (!auth) {
      setAuthChecking(false);
      return;
    }
    return onAuthStateChanged(auth, (user) => {
      if (pendingGoogleCredential.current) {
        setAuthChecking(false);
        return;
      }
      if (!user) {
        authInitializationRef.current = null;
        setAuthUser(null);
        setAuthChecking(false);
        return;
      }
      setAuthChecking(true);
      void completeAuthentication(user)
        .catch(async (error: unknown) => {
          setLoginError(messageFrom(error));
          await signOut(auth);
          setAuthUser(null);
        })
        .finally(() => setAuthChecking(false));
    });
  }, [completeAuthentication]);

  const handleLogin = useCallback(
    async (password: string) => {
      setLoginError('');
      if (!firebaseAuth || !adminLoginEmail) {
        setLoginError('Firebase admin login is not configured.');
        return;
      }
      setLoginBusy(true);
      try {
        const credential = await signInWithEmailAndPassword(
          firebaseAuth,
          adminLoginEmail,
          password
        );
        if (pendingGoogleCredential.current) {
          await linkWithCredential(credential.user, pendingGoogleCredential.current);
          pendingGoogleCredential.current = null;
          await completeAuthentication(credential.user);
        }
      } catch (error) {
        if (firebaseAuth.currentUser) await signOut(firebaseAuth);
        setLoginError(messageFrom(error));
      } finally {
        setLoginBusy(false);
      }
    },
    [completeAuthentication]
  );

  const handleGoogleLogin = useCallback(async () => {
    setLoginError('');
    if (!firebaseAuth || !adminLoginEmail) {
      setLoginError('Firebase admin login is not configured.');
      return;
    }

    setLoginBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithRedirect(firebaseAuth, provider);
    } catch (error) {
      setLoginError(messageFrom(error));
    } finally {
      setLoginBusy(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    if (firebaseAuth) await signOut(firebaseAuth);
    authInitializationRef.current = null;
    setAuthUser(null);
    onSignedOutRef.current();
  }, []);

  return {
    authUser,
    adminUsername,
    loginBusy,
    authChecking,
    loginError,
    handleLogin,
    handleGoogleLogin,
    handleLogout,
  };
}

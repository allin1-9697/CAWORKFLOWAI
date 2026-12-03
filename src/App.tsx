import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirmOnboarding } from './components/FirmOnboarding';
import { PublicWebsite } from './components/PublicWebsite';
import { WorkspaceShell } from './components/workspace/WorkspaceShell';
import { useFirmWorkspace } from './hooks/useFirmWorkspace';
import { auth, db, signOutUser, testFirestoreConnection } from './lib/firebase';
import type { PublicPageId, UserProfile } from './types/ca360';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [viewMode, setViewMode] = useState<'public' | 'workspace'>('public');
  const [publicPage, setPublicPage] = useState<PublicPageId>('home');
  const [activeFirmId, setActiveFirmId] = useState<string | null>(null);
  const [firmResolving, setFirmResolving] = useState(false);

  const isSuperAdmin = Boolean(user?.email && user.email === 'trendtaxsolutions@gmail.com' && user.emailVerified);
  const workspaceData = useFirmWorkspace(user ? activeFirmId : null, isSuperAdmin);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setActiveFirmId(null);
        return;
      }

      setFirmResolving(true);
      try {
        const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (userSnap.exists()) {
          const profile = userSnap.data() as UserProfile;
          if (profile.firmId) {
            setActiveFirmId(profile.firmId);
            setFirmResolving(false);
            return;
          }
        }
        // Fallback: check if user already owns a firm
        const firmsSnap = await getDocs(
          query(collection(db, 'firms'), where('ownerId', '==', firebaseUser.uid), limit(1))
        );
        if (!firmsSnap.empty) {
          setActiveFirmId(firmsSnap.docs[0].id);
        } else {
          setActiveFirmId(null);
        }
      } catch {
        setActiveFirmId(null);
      } finally {
        setFirmResolving(false);
      }
    });
    return () => unsub();
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Initializing CA360 AI...
      </div>
    );
  }

  if (viewMode === 'workspace' && user) {
    if (firmResolving) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
          Resolving CA Firm tenant workspace...
        </div>
      );
    }

    if (!activeFirmId) {
      return (
        <FirmOnboarding
          user={user}
          onComplete={(firmId) => setActiveFirmId(firmId)}
          onBackToSite={() => setViewMode('public')}
        />
      );
    }

    return (
      <WorkspaceShell
        user={user}
        isSuperAdmin={isSuperAdmin}
        data={workspaceData}
        onSignOut={async () => {
          await signOutUser();
          setViewMode('public');
          setPublicPage('home');
        }}
        onViewPublicSite={() => {
          setViewMode('public');
          setPublicPage('home');
        }}
      />
    );
  }

  return (
    <PublicWebsite
      currentPage={publicPage}
      onNavigate={(page) => setPublicPage(page)}
      onEnterWorkspace={() => setViewMode('workspace')}
      isAuthenticated={Boolean(user)}
      userEmail={user?.email}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}

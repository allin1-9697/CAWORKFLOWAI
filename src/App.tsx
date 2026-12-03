import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, MailCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirmOnboarding } from './components/FirmOnboarding';
import { PublicWebsite } from './components/PublicWebsite';
import { WorkspaceShell } from './components/workspace/WorkspaceShell';
import { useFirmWorkspace } from './hooks/useFirmWorkspace';
import { auth, db, signOutUser, testFirestoreConnection } from './lib/firebase';
import type { FirmInvite, PublicPageId, UserProfile } from './types/ca360';

function getInviteParamFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('invite');
    return val && /^[a-zA-Z0-9_-]{1,128}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [viewMode, setViewMode] = useState<'public' | 'workspace'>(() =>
    getInviteParamFromUrl() ? 'workspace' : 'public'
  );
  const [publicPage, setPublicPage] = useState<PublicPageId>(() =>
    getInviteParamFromUrl() ? 'auth' : 'home'
  );
  const [activeFirmId, setActiveFirmId] = useState<string | null>(null);
  const [pendingInvites, setPendingInvites] = useState<FirmInvite[]>([]);
  const [inviteBusyId, setInviteBusyId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [firmResolving, setFirmResolving] = useState(false);

  const isSuperAdmin = Boolean(
    user?.email && user.email === 'trendtaxsolutions@gmail.com' && user.emailVerified
  );
  const workspaceData = useFirmWorkspace(
    user ? user.uid : null,
    userProfile,
    user ? activeFirmId : null,
    isSuperAdmin
  );

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setActiveFirmId(null);
        setUserProfile(null);
        setPendingInvites([]);
        return;
      }

      setFirmResolving(true);
      try {
        const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (userSnap.exists()) {
          const profile = userSnap.data() as UserProfile;
          setUserProfile(profile);
          if (profile.firmId) {
            setActiveFirmId(profile.firmId);
            setFirmResolving(false);
            return;
          }
        } else {
          setUserProfile(null);
        }

        // Fallback: check if user already owns a firm
        const firmsSnap = await getDocs(
          query(collection(db, 'firms'), where('ownerId', '==', firebaseUser.uid), limit(1))
        );
        if (!firmsSnap.empty) {
          const ownedFirmId = firmsSnap.docs[0].id;
          setActiveFirmId(ownedFirmId);
          setUserProfile({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || 'Managing Partner',
            firmId: ownedFirmId,
            role:
              firebaseUser.email === 'trendtaxsolutions@gmail.com' && firebaseUser.emailVerified
                ? 'super_admin'
                : 'partner',
          });
          setFirmResolving(false);
          return;
        }

        // Check for pending email-verified invitations
        setActiveFirmId(null);
        const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
        if (normalizedEmail && firebaseUser.emailVerified) {
          const inviteSnap = await getDocs(
            query(
              collection(db, 'invites'),
              where('inviteeEmail', '==', normalizedEmail),
              where('status', '==', 'pending')
            )
          );
          const list = inviteSnap.docs.map((d) => d.data() as FirmInvite);
          const urlInviteId = getInviteParamFromUrl();
          list.sort((a, b) => (a.id === urlInviteId ? -1 : b.id === urlInviteId ? 1 : 0));
          setPendingInvites(list);
        } else {
          setPendingInvites([]);
        }
      } catch {
        setActiveFirmId(null);
      } finally {
        setFirmResolving(false);
      }
    });
    return () => unsub();
  }, []);

  const handleAcceptInvite = async (invite: FirmInvite) => {
    if (!user) return;
    setInviteError(null);
    setInviteBusyId(invite.id);
    try {
      if (invite.role === 'client') {
        if (invite.clientId) {
          try {
            await updateDoc(doc(db, 'firms', invite.firmId, 'clients', invite.clientId), {
              clientUid: user.uid,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Client record may already be linked or lacks matching email; user profile & invite still bind safely
          }
        }
      } else {
        await setDoc(doc(db, 'firms', invite.firmId, 'members', user.uid), {
          id: user.uid,
          firmId: invite.firmId,
          firmOwnerId: invite.firmOwnerId,
          name: user.displayName || invite.inviteeName,
          email: (user.email || invite.inviteeEmail).toLowerCase(),
          designation: invite.designation || invite.role,
          department: invite.department || 'Practice Team',
          role: invite.role,
          branch: invite.branch || 'Head Office',
          attendanceStatus: 'present',
          activeTasksCount: 0,
          inviteId: invite.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const nextProfile: UserProfile = {
        uid: user.uid,
        email: (user.email || invite.inviteeEmail).toLowerCase(),
        displayName: user.displayName || invite.inviteeName,
        firmId: invite.firmId,
        role: invite.role,
        ...(invite.clientId ? { clientId: invite.clientId } : {}),
        ...(invite.branch ? { branchName: invite.branch } : {}),
      };

      const userRef = doc(db, 'users', user.uid);
      const existingUser = await getDoc(userRef);
      if (existingUser.exists()) {
        await updateDoc(userRef, {
          displayName: nextProfile.displayName,
          firmId: invite.firmId,
          role: invite.role,
          ...(invite.clientId ? { clientId: invite.clientId } : {}),
          ...(invite.branch ? { branchName: invite.branch } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          ...nextProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'invites', invite.id), {
        status: 'accepted',
        acceptedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });

      setPendingInvites([]);
      setUserProfile(nextProfile);
      setActiveFirmId(invite.firmId);
      setViewMode('workspace');
      if (window.location.search.includes('invite=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to accept invitation.');
    } finally {
      setInviteBusyId(null);
    }
  };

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

    if (!activeFirmId && pendingInvites.length > 0) {
      return (
        <div className="min-h-screen bg-gradient-to-br from-[#EEF6FF] via-[#F4FBF9] to-[#FFF8EC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D9488]">
                <MailCheck className="w-4 h-4" />
                <span>Firm Workspace Invitation</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingInvites([])}
                className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Skip & Register New Firm</span>
              </button>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0B1F3A]">You have been invited to join a CA Firm</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Signed in with verified email <strong>{user.email}</strong>. Accept an invitation below to enter the workspace.
              </p>
            </div>
            {inviteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {inviteError}
              </div>
            )}
            <div className="space-y-3">
              {pendingInvites.map((inv) => (
                <div key={inv.id} className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-[#0B1F3A]">{inv.firmName}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Role: <strong className="capitalize">{inv.role === 'client' ? 'Client Portal Access' : inv.role}</strong>
                        {inv.clientName ? ` · Client: ${inv.clientName}` : ''}
                        {inv.branch ? ` · Branch: ${inv.branch}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={inviteBusyId === inv.id}
                    onClick={() => handleAcceptInvite(inv)}
                    className="w-full py-2.5 bg-[#0D9488] text-white text-xs font-semibold rounded-lg hover:bg-[#0F766E] disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{inviteBusyId === inv.id ? 'Joining Workspace...' : 'Accept & Enter Workspace'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (!activeFirmId) {
      return (
        <FirmOnboarding
          user={user}
          onComplete={(firmId, profile) => {
            setUserProfile(profile);
            setActiveFirmId(firmId);
          }}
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

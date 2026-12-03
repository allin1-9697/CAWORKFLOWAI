import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Building2, CheckCircle2 } from 'lucide-react';
import React, { useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DAY_MS, PLAN_CATALOG, TRIAL_DURATION_DAYS } from '../lib/plans';
import { seedSyntheticFirmWorkspace } from '../lib/seedFirmData';
import { firmInputSchema, makeSafeId } from '../lib/validators';
import type { UserProfile } from '../types/ca360';

interface FirmOnboardingProps {
  user: User;
  onComplete: (firmId: string, profile: UserProfile) => void;
  onBackToSite: () => void;
}

export const FirmOnboarding: React.FC<FirmOnboardingProps> = ({ user, onComplete, onBackToSite }) => {
  const [name, setName] = useState(`${user.displayName?.split(' ')[0] || 'Apex'} & Associates Chartered Accountants`);
  const [icaiFrn, setIcaiFrn] = useState('128490W');
  const [pan, setPan] = useState('AABFA4821K');
  const [gstin, setGstin] = useState('27AABFA4821K1Z4');
  const [city, setCity] = useState('Mumbai');
  const [state, setState] = useState('Maharashtra');
  const [plan, setPlan] = useState<'trial' | 'starter' | 'professional' | 'enterprise'>('trial');
  const [seedSampleData, setSeedSampleData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = firmInputSchema.safeParse({
      name,
      icaiFrn,
      pan,
      gstin,
      city,
      state,
      plan,
      billingCycle: 'annual',
    });

    if (!parsed.success) {
      setError('Please enter a valid CA Firm Name (minimum 2 characters).');
      return;
    }

    setSubmitting(true);
    const firmId = makeSafeId('firm');
    const isBootstrappedSuperAdmin = user.email === 'trendtaxsolutions@gmail.com' && user.emailVerified;
    const userRole: UserProfile['role'] = isBootstrappedSuperAdmin ? 'super_admin' : 'partner';
    const effectivePlan: 'trial' | 'starter' | 'professional' | 'enterprise' = isBootstrappedSuperAdmin
      ? parsed.data.plan
      : 'trial';
    const effectiveStatus =
      isBootstrappedSuperAdmin && effectivePlan !== 'trial' ? 'active' : 'trialing';
    const trialEndsAtMs = Date.now() + TRIAL_DURATION_DAYS * DAY_MS;

    try {
      await setDoc(doc(db, 'firms', firmId), {
        id: firmId,
        ownerId: user.uid,
        name: parsed.data.name,
        icaiFrn: parsed.data.icaiFrn || '',
        pan: parsed.data.pan || '',
        gstin: parsed.data.gstin || '',
        city: parsed.data.city || 'Mumbai',
        state: parsed.data.state || 'Maharashtra',
        plan: effectivePlan,
        requestedPlan: parsed.data.plan,
        billingCycle: 'annual',
        subscriptionStatus: effectiveStatus,
        branches: [`${parsed.data.city || 'Mumbai'} HQ`, 'Pune Branch'],
        trialEndsAtMs,
        aiRunsUsed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // If user selected a paid tier during trial signup, notify platform admin via demoLeads
      if (!isBootstrappedSuperAdmin && parsed.data.plan !== 'trial' && user.email) {
        const leadId = makeSafeId('lead');
        await setDoc(doc(db, 'demoLeads', leadId), {
          id: leadId,
          name: user.displayName || 'Managing Partner',
          email: user.email,
          firmName: parsed.data.name,
          firmSize: `Plan Interest: ${parsed.data.plan.toUpperCase()}`,
          message: `Firm ${firmId} started 14-day trial and requested activation for ${parsed.data.plan.toUpperCase()} plan.`,
          createdAt: serverTimestamp(),
        });
      }

      const branchName = `${parsed.data.city || 'Mumbai'} HQ`;
      const userRef = doc(db, 'users', user.uid);
      const existingUser = await getDoc(userRef);
      const resolvedProfile: UserProfile = {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'Managing Partner',
        firmId,
        role: userRole,
        branchName,
      };

      if (existingUser.exists()) {
        await updateDoc(userRef, {
          displayName: resolvedProfile.displayName,
          firmId,
          branchName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          ...resolvedProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (seedSampleData) {
        await seedSyntheticFirmWorkspace(
          firmId,
          user.uid,
          resolvedProfile.displayName,
          user.email || 'partner@ca360.in'
        );
      }

      onComplete(firmId, resolvedProfile);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `firms/${firmId}`);
      } catch (wrapped) {
        setError(wrapped instanceof Error ? wrapped.message : 'Unable to register firm workspace.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EEF6FF] via-[#F4FBF9] to-[#FFF8EC] flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-[#0B1F3A]">
            <span className="p-2 rounded-lg bg-teal-50 text-[#0D9488]">
              <Building2 className="w-4 h-4" />
            </span>
            <span className="text-sm font-semibold">Tenant Workspace Registration</span>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="text-xs font-medium text-slate-500 hover:text-[#0B1F3A] transition-colors"
          >
            Back to Website
          </button>
        </div>

        <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-[#0B1F3A]">Configure your CA Firm Workspace</h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
          Signed in as <span className="font-semibold text-[#0B1F3A]">{user.email}</span>. Every new firm begins with a 14-day full-featured free trial inside an isolated Cloud Firestore tenant.
        </p>

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">CA Firm Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ICAI FRN</label>
              <input
                type="text"
                value={icaiFrn}
                onChange={(e) => setIcaiFrn(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Firm PAN</label>
              <input
                type="text"
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Firm GSTIN</label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">HQ City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State / UT</label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Intended Tier (14-Day Trial First)</label>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as typeof plan)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              >
                <option value="trial">14-Day Free Trial</option>
                <option value="starter">Starter (₹{PLAN_CATALOG.starter.annualPriceInr.toLocaleString('en-IN')}/mo)</option>
                <option value="professional">Professional (₹{PLAN_CATALOG.professional.annualPriceInr.toLocaleString('en-IN')}/mo)</option>
                <option value="enterprise">Enterprise (₹{PLAN_CATALOG.enterprise.annualPriceInr.toLocaleString('en-IN')}/mo)</option>
              </select>
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={seedSampleData}
              onChange={(e) => setSeedSampleData(e.target.checked)}
              className="mt-1 accent-[#0D9488]"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-900">Populate synthetic Indian CA starter records</strong> (sample clients, GSTR-1/3B, ITR-3, Statutory Audit, MCA Form 8, Vouchers, Invoices, and Automation rules) into Firestore so you can test every module immediately.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132C4E] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-teal-400" />
            <span>{submitting ? 'Provisioning Firm Workspace...' : 'Start 14-Day Free Trial'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

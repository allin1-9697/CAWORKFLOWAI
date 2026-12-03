import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Clock, PauseCircle, Shield, XCircle } from 'lucide-react';
import React, { useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { DAY_MS, extractTimestampMs, getFirmTrialStatus, PLAN_CATALOG } from '../../lib/plans';
import type { Firm } from '../../types/ca360';

interface SuperAdminViewProps {
  data: WorkspaceDataState;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({ data }) => {
  const [busyFirmId, setBusyFirmId] = useState<string | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  const updateFirmFields = async (firm: Firm, fields: Record<string, unknown>, msg: string) => {
    setBusyFirmId(firm.id);
    setAdminFeedback(null);
    try {
      await updateDoc(doc(db, 'firms', firm.id), {
        ...fields,
        updatedAt: serverTimestamp(),
      });
      setAdminFeedback(`${firm.name}: ${msg}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}`);
    } finally {
      setBusyFirmId(null);
    }
  };

  const handlePlanChange = (firm: Firm, plan: Firm['plan']) => {
    const status: Firm['subscriptionStatus'] = plan === 'trial' ? 'trialing' : 'active';
    return updateFirmFields(
      firm,
      {
        plan,
        subscriptionStatus: status,
        ...(plan === 'trial' && !firm.trialEndsAtMs
          ? { trialEndsAtMs: Date.now() + 14 * DAY_MS }
          : {}),
      },
      `switched to ${plan.toUpperCase()} (${status}).`
    );
  };

  const handleExtendTrial = (firm: Firm) => {
    const status = getFirmTrialStatus(firm);
    const baseMs = Math.max(Date.now(), status.trialEndsAtMs || Date.now());
    return updateFirmFields(
      firm,
      {
        plan: 'trial',
        subscriptionStatus: 'trialing',
        trialEndsAtMs: baseMs + 14 * DAY_MS,
      },
      'extended 14-day trial window.'
    );
  };

  const handleActivate = (firm: Firm) => {
    const targetPlan =
      firm.plan !== 'trial'
        ? firm.plan
        : firm.requestedPlan && firm.requestedPlan !== 'trial'
        ? firm.requestedPlan
        : 'starter';
    return updateFirmFields(
      firm,
      {
        plan: targetPlan,
        subscriptionStatus: 'active',
      },
      `activated on ${targetPlan.toUpperCase()} plan.`
    );
  };

  const activePaidFirms = data.allFirms.filter((f) => f.subscriptionStatus === 'active' && f.plan !== 'trial');
  const activePaidCount = activePaidFirms.length;
  const estMrrInr = activePaidFirms.reduce((sum, f) => {
    const p = PLAN_CATALOG[f.plan];
    const unitRev = f.billingCycle === 'monthly' ? p?.monthlyPriceInr || 0 : p?.annualPriceInr || 0;
    return sum + unitRev;
  }, 0);
  const estTotalCostInr = data.allFirms
    .filter((f) => f.subscriptionStatus === 'active' || f.subscriptionStatus === 'trialing')
    .reduce((sum, f) => sum + (PLAN_CATALOG[f.plan]?.estimatedCostInr || 0), 0);
  const estMarginPct = estMrrInr > 0 ? Math.round(((estMrrInr - estTotalCostInr) / estMrrInr) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="bg-[#0B1F3A] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-teal-300 font-medium inline-flex items-center gap-1.5">
            <Shield className="w-4 h-4" />
            <span>Platform Owner Governance Console</span>
          </p>
          <h2 className="mt-1 text-xl font-bold">CA360 AI Super Admin Control</h2>
          <p className="mt-1 text-xs text-slate-300">
            Pricing calibrated for 30%–40% owner gross margin over Cloud Run, Firestore, and Gemini AI/OCR costs.
          </p>
        </div>
        <div className="flex flex-wrap gap-6 text-xs font-mono tabular-nums">
          <div>
            <p className="text-slate-400">Firms ({activePaidCount} paid)</p>
            <p className="text-xl font-bold">{data.allFirms.length}</p>
          </div>
          <div>
            <p className="text-slate-400">Est. MRR</p>
            <p className="text-xl font-bold text-teal-300">₹{estMrrInr.toLocaleString('en-IN')}</p>
          </div>
          <div>
            <p className="text-slate-400">Est. Cost</p>
            <p className="text-xl font-bold text-amber-300">₹{estTotalCostInr.toLocaleString('en-IN')}</p>
          </div>
          <div>
            <p className="text-slate-400">Net Margin</p>
            <p className="text-xl font-bold text-emerald-300">{estMrrInr > 0 ? `${estMarginPct}%` : '—'}</p>
          </div>
          <div>
            <p className="text-slate-400">Leads / Req</p>
            <p className="text-xl font-bold">{data.demoLeads.length}</p>
          </div>
        </div>
      </div>

      {/* Unit Economics Summary Strip for Owner */}
      <div className="grid sm:grid-cols-3 gap-4">
        {(['starter', 'professional', 'enterprise'] as const).map((tierKey) => {
          const p = PLAN_CATALOG[tierKey];
          const annualMargin = Math.round(((p.annualPriceInr - p.estimatedCostInr) / p.annualPriceInr) * 100);
          const monthlyMargin = Math.round(((p.monthlyPriceInr - p.estimatedCostInr) / p.monthlyPriceInr) * 100);
          return (
            <div key={tierKey} className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-1">
              <div className="flex items-center justify-between font-semibold text-[#0B1F3A]">
                <span>{p.label}</span>
                <span className="text-[#0D9488] font-mono">{annualMargin}%–{monthlyMargin}% Margin</span>
              </div>
              <p className="text-slate-600 font-mono">
                Price: ₹{p.annualPriceInr.toLocaleString('en-IN')} ann / ₹{p.monthlyPriceInr.toLocaleString('en-IN')} mo
              </p>
              <p className="text-slate-500 font-mono">
                Est. Owner Cost: ₹{p.estimatedCostInr.toLocaleString('en-IN')}/mo · Profit: ₹{(p.annualPriceInr - p.estimatedCostInr).toLocaleString('en-IN')}–₹{(p.monthlyPriceInr - p.estimatedCostInr).toLocaleString('en-IN')}
              </p>
            </div>
          );
        })}
      </div>

      {adminFeedback && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">
          {adminFeedback}
        </div>
      )}

      {/* Firms Subscription Registry */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">Registered CA Firms & Subscription Lifecycle</h3>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="pb-2.5 font-medium">CA Firm & Signup</th>
              <th className="pb-2.5 font-medium">ICAI FRN & City</th>
              <th className="pb-2.5 font-medium">Trial / Status</th>
              <th className="pb-2.5 font-medium">Plan Tier</th>
              <th className="pb-2.5 font-medium text-right">Lifecycle Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.allFirms.map((f) => {
              const trial = getFirmTrialStatus(f);
              const createdMs = extractTimestampMs(f.createdAt);
              const createdLabel = createdMs ? new Date(createdMs).toLocaleDateString('en-IN') : 'Recent';
              const busy = busyFirmId === f.id;
              return (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{f.name}</p>
                    <p className="text-xs font-mono text-slate-500">
                      {f.id} · Joined {createdLabel}
                    </p>
                    {f.requestedPlan && f.requestedPlan !== f.plan && (
                      <p className="text-xs text-amber-700 font-medium mt-0.5">
                        Requested: {f.requestedPlan.toUpperCase()}
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    <div>{f.icaiFrn || '-'} · {f.city || 'India'}</div>
                    <div className="font-mono text-slate-400">Owner: {f.ownerId.slice(0, 10)}…</div>
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    <span
                      className={`font-semibold ${
                        trial.isLocked
                          ? 'text-red-700'
                          : f.subscriptionStatus === 'active'
                          ? 'text-emerald-700'
                          : 'text-[#0D9488]'
                      }`}
                    >
                      {trial.isTrialExpired && f.plan === 'trial'
                        ? 'Trial Expired'
                        : f.subscriptionStatus}
                    </span>
                    {f.plan === 'trial' && trial.daysRemaining !== null && (
                      <p className="text-slate-500 font-mono mt-0.5">
                        {trial.daysRemaining}d remaining
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <select
                      value={f.plan}
                      disabled={busy}
                      onChange={(e) => handlePlanChange(f, e.target.value as Firm['plan'])}
                      className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-white"
                    >
                      <option value="trial">trial</option>
                      <option value="starter">starter</option>
                      <option value="professional">professional</option>
                      <option value="enterprise">enterprise</option>
                    </select>
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleActivate(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Activate</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleExtendTrial(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-50 border border-sky-200 text-sky-800 text-xs font-medium rounded hover:bg-sky-100 disabled:opacity-50"
                    >
                      <Clock className="w-3 h-3" />
                      <span>+14d Trial</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateFirmFields(f, { subscriptionStatus: 'past_due' }, 'marked past_due (suspended).')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium rounded hover:bg-amber-100 disabled:opacity-50"
                    >
                      <PauseCircle className="w-3 h-3" />
                      <span>Suspend</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateFirmFields(f, { subscriptionStatus: 'cancelled' }, 'marked cancelled.')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-50 border border-red-200 text-red-800 text-xs font-medium rounded hover:bg-red-100 disabled:opacity-50"
                    >
                      <XCircle className="w-3 h-3" />
                      <span>Cancel</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Demo Booking & Upgrade Requests */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">Inbound Website Demo & Plan Upgrade Requests</h3>
        {data.demoLeads.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No demo leads or upgrade requests submitted yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Contact</th>
                <th className="pb-2.5 font-medium">Firm Name & Tier</th>
                <th className="pb-2.5 font-medium">Message / Payment Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.demoLeads.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{l.name}</p>
                    <p className="text-xs text-slate-500">{l.email}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700">{l.firmName} · {l.firmSize || '-'}</td>
                  <td className="py-3 text-xs text-slate-600">{l.message || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

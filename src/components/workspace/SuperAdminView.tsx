import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Shield } from 'lucide-react';
import React from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { Firm } from '../../types/ca360';

interface SuperAdminViewProps {
  data: WorkspaceDataState;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({ data }) => {
  const updatePlan = async (firm: Firm, plan: Firm['plan']) => {
    try {
      await updateDoc(doc(db, 'firms', firm.id), {
        plan,
        subscriptionStatus: plan === 'trial' ? 'trialing' : 'active',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}`);
    }
  };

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
            Confidential client tax documents remain restricted inside each CA firm’s tenant subcollections by default.
          </p>
        </div>
        <div className="flex gap-6 text-xs font-mono tabular-nums">
          <div>
            <p className="text-slate-400">Registered Firms</p>
            <p className="text-xl font-bold">{data.allFirms.length}</p>
          </div>
          <div>
            <p className="text-slate-400">Demo Leads</p>
            <p className="text-xl font-bold">{data.demoLeads.length}</p>
          </div>
        </div>
      </div>

      {/* Firms Subscription Registry */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">Registered CA Firms & Subscriptions</h3>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="pb-2.5 font-medium">CA Firm</th>
              <th className="pb-2.5 font-medium">ICAI FRN & City</th>
              <th className="pb-2.5 font-medium">Status</th>
              <th className="pb-2.5 font-medium text-right">Plan Tier</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.allFirms.map((f) => (
              <tr key={f.id} className="hover:bg-slate-50">
                <td className="py-3 pr-4">
                  <p className="font-medium text-slate-900">{f.name}</p>
                  <p className="text-xs font-mono text-slate-500">{f.id}</p>
                </td>
                <td className="py-3 pr-4 text-xs text-slate-600">
                  {f.icaiFrn || '-'} · {f.city || 'India'}
                </td>
                <td className="py-3 pr-4 text-xs font-medium text-[#0D9488]">{f.subscriptionStatus}</td>
                <td className="py-3 text-right">
                  <select
                    value={f.plan}
                    onChange={(e) => updatePlan(f, e.target.value as Firm['plan'])}
                    className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-white"
                  >
                    <option value="trial">trial</option>
                    <option value="starter">starter</option>
                    <option value="professional">professional</option>
                    <option value="enterprise">enterprise</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Demo Booking Leads */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">Inbound Website Demo Requests</h3>
        {data.demoLeads.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No demo leads submitted yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Contact</th>
                <th className="pb-2.5 font-medium">Firm Name & Size</th>
                <th className="pb-2.5 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.demoLeads.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{l.name}</p>
                    <p className="text-xs text-slate-500">{l.email}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700">{l.firmName} · {l.firmSize}</td>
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

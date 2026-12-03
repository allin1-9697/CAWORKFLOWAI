import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Bot, Check, Download, ExternalLink, Send, ShieldAlert, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { auth, db, getAuthHeaders, handleFirestoreError, OperationType } from '../../lib/firebase';
import { checkQuota } from '../../lib/plans';
import { makeSafeId } from '../../lib/validators';
import type { AgentMeta, AiAuditLog } from '../../types/ca360';

interface AiAgentsPanelProps {
  data: WorkspaceDataState;
  compactDrawer?: boolean;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  agentName?: string;
  sources?: Array<{ title: string; uri: string }>;
  requiresApproval?: boolean;
}

const QUICK_PROMPTS = [
  'Show all GST returns and overdue compliance tasks due soon',
  'Find clients with pending KYC or missing verification documents',
  'Draft a polite reminder for clients who have not uploaded invoices',
  'Show revenue billed and outstanding receivables across invoices',
  'Research latest Indian Income Tax & GST compliance circulars',
];

export const AiAgentsPanel: React.FC<AiAgentsPanelProps> = ({ data, compactDrawer = false }) => {
  const firm = data.firm;
  const [agents, setAgents] = useState<AgentMeta[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('chief_manager');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents')
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.agents)) {
          setAgents(json.agents as AgentMeta[]);
        }
      })
      .catch(() => {
        // Fallback agent list if endpoint unavailable briefly
      });
  }, []);

  if (!firm) return null;

  const buildFirmContext = () => ({
    firmName: firm.name,
    city: firm.city,
    plan: firm.plan,
    totalClients: data.clients.length,
    clientsPendingKyc: data.clients.filter((c) => c.kycStatus !== 'Verified').map((c) => c.name),
    pendingOrOverdueTasks: data.tasks
      .filter((t) => t.status !== 'Completed')
      .slice(0, 12)
      .map((t) => ({ title: t.title, client: t.clientName, module: t.module, dueDate: t.dueDate, status: t.status })),
    gstRecords: data.gstRecords.map((g) => ({
      client: g.clientName,
      returnType: g.returnType,
      period: g.period,
      status: g.status,
      itcMismatch: g.itcMismatch,
    })),
    taxReturns: data.taxReturns.map((r) => ({
      client: r.clientName,
      form: r.itrForm,
      regime: r.regime,
      status: r.status,
    })),
    invoices: data.invoices.map((i) => ({
      number: i.invoiceNumber,
      client: i.clientName,
      amount: i.totalAmount,
      status: i.status,
    })),
    teamMembers: data.members.map((m) => ({ name: m.name, role: m.role, branch: m.branch })),
  });

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || loading) return;

    const usedRuns = Math.max(
      firm.aiRunsUsed || 0,
      data.aiLogs.length + data.documents.filter((d) => d.confidenceScore !== undefined).length
    );
    const quota = checkQuota(firm, 'aiRuns', usedRuns);
    if (!quota.allowed) {
      setError(quota.message || 'Monthly AI & OCR quota reached.');
      return;
    }

    setError(null);
    setPrompt('');

    const nextHistory: ChatTurn[] = [...messages, { role: 'user', text }];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/orchestrate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentId: selectedAgentId,
          prompt: text,
          firmContext: buildFirmContext(),
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI agent request failed');

      const assistantTurn: ChatTurn = {
        role: 'assistant',
        text: json.reply,
        agentName: json.agentName,
        sources: json.groundingSources || [],
        requiresApproval: Boolean(json.requiresApproval),
      };
      setMessages([...nextHistory, assistantTurn]);

      // Persist execution audit log to tenant Firestore
      const uid = auth.currentUser?.uid;
      if (uid) {
        const logId = makeSafeId('ailog');
        await setDoc(doc(db, 'firms', firm.id, 'aiLogs', logId), {
          id: logId,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          agentId: json.agentId || selectedAgentId,
          agentName: json.agentName || 'Chief AI Manager',
          prompt: text.slice(0, 1900),
          summary: String(json.reply || '').slice(0, 3900),
          requiresApproval: Boolean(json.requiresApproval),
          approvalStatus: json.requiresApproval ? 'Pending Approval' : 'Not Required',
          executedByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (data.isFirmOwner) {
        updateDoc(doc(db, 'firms', firm.id), {
          aiRunsUsed: usedRuns + 1,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI orchestrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleApprovalDecision = async (log: AiAuditLog, decision: 'Approved' | 'Rejected') => {
    try {
      await updateDoc(doc(db, 'firms', firm.id, 'aiLogs', log.id), {
        approvalStatus: decision,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/aiLogs/${log.id}`);
    }
  };

  const downloadMarkdown = (turn: ChatTurn, idx: number) => {
    const blob = new Blob([`# ${turn.agentName || 'CA360 AI'}\n\n${turn.text}`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ca360_ai_output_${idx + 1}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={compactDrawer ? 'flex flex-col h-full gap-4' : 'space-y-6'}>
      {!compactDrawer && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Governed Multi-Agent Ecosystem</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">12 Specialized CA Agents & Human Approval Queue</h2>
            <p className="text-xs text-slate-500">
              Tenant-scoped to {firm.name} · AI never submits statutory filings or signs audit opinions autonomously.
            </p>
          </div>
          <select
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white text-[#0B1F3A]"
          >
            {(agents.length > 0
              ? agents
              : [{ id: 'chief_manager', name: 'Chief AI Manager', roleTitle: 'Orchestrator' }]
            ).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.roleTitle}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Agent Roster Chips (when full page) */}
      {!compactDrawer && agents.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {agents.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelectedAgentId(a.id)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                selectedAgentId === a.id
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-[#0D9488]'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className={selectedAgentId === a.id ? 'text-teal-300 font-medium' : 'text-[#0D9488] font-medium'}>
                  {a.roleTitle}
                </span>
                {a.requiresApprovalByDefault && (
                  <ShieldAlert className="w-3.5 h-3.5 opacity-75" />
                )}
              </div>
              <p className="mt-1 text-sm font-bold">{a.name}</p>
              <p className={`mt-1 text-xs line-clamp-2 ${selectedAgentId === a.id ? 'text-slate-300' : 'text-slate-500'}`}>
                {a.domain}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Chat & Output Workspace */}
      <div className={`grid ${compactDrawer ? 'grid-cols-1 flex-1 min-h-0' : 'lg:grid-cols-12'} gap-6`}>
        <div
          className={`${compactDrawer ? 'flex flex-col h-full' : 'lg:col-span-8 flex flex-col min-h-[460px]'} bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
              <Bot className="w-4 h-4 text-[#0D9488]" />
              <span>
                {agents.find((a) => a.id === selectedAgentId)?.name || 'Chief AI Manager'}
              </span>
            </div>
            {compactDrawer && (
              <select
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                className="px-2 py-1 border border-slate-300 rounded text-xs bg-white"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="space-y-3 py-4">
                <p className="text-xs text-slate-500">
                  Ask in natural language across your live firm records, GST/Tax filings, or regulatory circulars:
                </p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => handleSend(qp)}
                      className="text-left text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg hover:border-[#0D9488] text-slate-700"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-xl text-sm ${
                    m.role === 'user'
                      ? 'bg-[#0B1F3A] text-white ml-8'
                      : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                      <span className="font-semibold text-[#0B1F3A]">{m.agentName}</span>
                      <button
                        type="button"
                        onClick={() => downloadMarkdown(m, idx)}
                        className="inline-flex items-center gap-1 text-[#0D9488] hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.text}</div>
                  {m.requiresApproval && (
                    <p className="mt-3 pt-2 border-t border-slate-200 text-xs text-amber-800 font-medium">
                      Logged to Partner Approval Queue before any external client dispatch or statutory step.
                    </p>
                  )}
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-slate-200 space-y-1">
                      <p className="text-xs font-medium text-slate-600">Grounded Sources:</p>
                      {m.sources.map((src, i) => (
                        <a
                          key={i}
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs text-[#0D9488] hover:underline truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            {loading && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                Orchestrating agent response with firm context...
              </div>
            )}
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">{error}</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-200 flex gap-2 bg-white"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask Chief AI Manager or selected agent..."
              className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Run</span>
            </button>
          </form>
        </div>

        {/* Approval Queue & Execution Audit Log */}
        {!compactDrawer && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 max-h-[540px] overflow-y-auto">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Human Approval & Audit Log</h3>
              <p className="text-xs text-slate-500">Every agent execution is logged to Firestore.</p>
            </div>
            {data.aiLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No AI executions logged yet. Run any agent on the left to test governed logging.
              </p>
            ) : (
              <div className="space-y-3">
                {data.aiLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0B1F3A]">{log.agentName}</span>
                      <span
                        className={`font-medium ${
                          log.approvalStatus === 'Pending Approval'
                            ? 'text-amber-700'
                            : log.approvalStatus === 'Approved'
                            ? 'text-emerald-700'
                            : log.approvalStatus === 'Rejected'
                            ? 'text-red-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {log.approvalStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">{log.prompt}</p>
                    {log.approvalStatus === 'Pending Approval' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleApprovalDecision(log, 'Approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0D9488] text-white text-xs rounded-md"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprovalDecision(log, 'Rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 text-slate-700 text-xs rounded-md"
                        >
                          <X className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

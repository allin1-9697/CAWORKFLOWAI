import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { CA360_AGENTS } from './server/agents.ts';
import { verifyFirebaseToken, type AuthenticatedRequest } from './server/auth.ts';
import { compareIndianTaxRegimes } from './server/taxEngine.ts';

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '10mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple sliding-window rate limiter for API routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req, res, next) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 60) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute before retrying.' });
    return;
  }
  bucket.count += 1;
  next();
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'CA360 AI',
    timestamp: new Date().toISOString(),
  });
});

// List agent catalog
app.get('/api/agents', (_req, res) => {
  const agents = Object.values(CA360_AGENTS).map((a) => ({
    id: a.id,
    name: a.name,
    roleTitle: a.roleTitle,
    domain: a.domain,
    requiresApprovalByDefault: a.requiresApprovalByDefault,
    useSearchGrounding: a.useSearchGrounding,
    permissions: a.permissions,
  }));
  res.json({ agents });
});

// Orchestrate AI Agent request (authenticated)
const orchestrateSchema = z.object({
  agentId: z.string().min(1).max(60),
  prompt: z.string().min(1).max(4000),
  firmContext: z.record(z.string(), z.unknown()).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(4000),
      })
    )
    .max(12)
    .optional(),
});

app.post('/api/ai/orchestrate', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = orchestrateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI request payload.', details: parsed.error.flatten() });
      return;
    }

    const { agentId, prompt, firmContext, history } = parsed.data;
    const agent = CA360_AGENTS[agentId] || CA360_AGENTS.chief_manager;
    const ai = getGeminiClient();

    const contextSummary = firmContext
      ? `\n\nActive Tenant Workspace Context (strictly scoped to current CA firm):\n${JSON.stringify(firmContext, null, 2)}`
      : '';

    const historyText =
      history && history.length > 0
        ? `\n\nRecent Conversation:\n${history.map((h) => `${h.role.toUpperCase()}: ${h.text}`).join('\n')}`
        : '';

    const fullPrompt = `${prompt}${contextSummary}${historyText}`;

    const config: Record<string, unknown> = {
      systemInstruction: `${agent.systemPrompt}\n\nOutput clean Markdown. Keep responses structured, actionable for Indian CA professionals, and never fabricate legal notifications or claim live government portal filing.`,
      thinkingConfig: {
        thinkingLevel: agent.id === 'chief_manager' || agent.id === 'research_agent' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      },
    };

    if (agent.useSearchGrounding) {
      config.tools = [{ googleSearch: {} }];
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: fullPrompt,
      config,
    });

    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks
        ?.map((chunk) => ({
          title: chunk.web?.title || 'Official Source',
          uri: chunk.web?.uri || '',
        }))
        .filter((c) => Boolean(c.uri)) || [];

    res.json({
      agentId: agent.id,
      agentName: agent.name,
      requiresApproval: agent.requiresApprovalByDefault,
      reply: response.text || 'No response generated.',
      groundingSources: groundingChunks,
      executedBy: req.authUser?.email,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI orchestration failed';
    res.status(500).json({ error: message });
  }
});

// Multimodal Document OCR & Structured Extraction
const extractDocSchema = z.object({
  fileName: z.string().min(1).max(240),
  mimeType: z.string().min(1).max(100),
  base64Data: z.string().max(9_000_000).optional(),
  textContent: z.string().max(100_000).optional(),
});

app.post('/api/ai/extract-document', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = extractDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document payload.' });
      return;
    }

    const { fileName, mimeType, base64Data, textContent } = parsed.data;
    if (!base64Data && !textContent) {
      res.status(400).json({ error: 'Provide either base64 file data or extracted text content.' });
      return;
    }

    const ai = getGeminiClient();
    const parts: Array<Record<string, unknown>> = [];

    if (base64Data && (mimeType.startsWith('image/') || mimeType === 'application/pdf')) {
      parts.push({
        inlineData: {
          mimeType,
          data: base64Data,
        },
      });
    }

    parts.push({
      text: `Extract structured Indian accounting/tax document intelligence from file "${fileName}".
${textContent ? `\nDocument Content:\n${textContent.slice(0, 30000)}` : ''}
Extract:
- category (GST Invoice, Bank Statement, Form 26AS / AIS, PAN / KYC, Balance Sheet, MCA / Secretarial, Salary / TDS, Other)
- partyName (vendor, supplier, or taxpayer name)
- pan (10-char PAN if visible, else empty string)
- gstin (15-char GSTIN if visible, else empty string)
- documentNumber (invoice/challan/reference number)
- documentDate (YYYY-MM-DD if determinable, else printed date)
- taxableAmountInr, taxAmountInr, totalAmountInr (numbers in INR, 0 if absent)
- confidenceScore (integer 0 to 100 reflecting legibility and certainty across GSTIN, date, and totals; score below 75 if blurry, partial, handwritten, or missing critical numbers)
- summary (1-2 sentence factual summary)
- missingFields (list of critical fields absent or illegible).`,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction:
          'You are the CA360 Document Intelligence Agent. Extract accurate fields without hallucinating PANs, GSTINs, dates, or figures not present in the document. Penalize confidenceScore honestly if any key field is illegible or uncertain.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              description:
                'One of: GST Invoice, Bank Statement, Form 26AS / AIS, PAN / KYC, Balance Sheet, MCA / Secretarial, Salary / TDS, Other',
            },
            partyName: { type: Type.STRING },
            pan: { type: Type.STRING },
            gstin: { type: Type.STRING },
            documentNumber: { type: Type.STRING },
            documentDate: { type: Type.STRING },
            taxableAmountInr: { type: Type.NUMBER },
            taxAmountInr: { type: Type.NUMBER },
            totalAmountInr: { type: Type.NUMBER },
            confidenceScore: { type: Type.INTEGER },
            summary: { type: Type.STRING },
            missingFields: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['category', 'confidenceScore', 'summary', 'missingFields'],
        },
      },
    });

    const jsonText = (response.text || '{}').trim();
    const extracted = JSON.parse(jsonText) as {
      category?: string;
      partyName?: string;
      pan?: string;
      gstin?: string;
      documentNumber?: string;
      documentDate?: string;
      taxableAmountInr?: number;
      taxAmountInr?: number;
      totalAmountInr?: number;
      confidenceScore?: number;
      summary?: string;
      missingFields?: string[];
    };

    const gstinClean = (extracted.gstin || '').trim().toUpperCase();
    const panClean = (extracted.pan || '').trim().toUpperCase();
    const confidenceScore = Math.max(0, Math.min(100, Math.round(Number(extracted.confidenceScore ?? 65))));
    const flagReasons: string[] = [];

    if (confidenceScore < 75) {
      flagReasons.push(`Low OCR confidence (${confidenceScore}% < 75% threshold)`);
    }
    if (gstinClean && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstinClean)) {
      flagReasons.push(`GSTIN "${gstinClean}" failed 15-character format validation`);
    }
    if (panClean && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panClean)) {
      flagReasons.push(`PAN "${panClean}" failed 10-character format validation`);
    }
    if (extracted.category === 'GST Invoice') {
      if (!gstinClean) flagReasons.push('Missing supplier/buyer GSTIN');
      if (!extracted.documentDate) flagReasons.push('Missing invoice date');
      if (!extracted.totalAmountInr || extracted.totalAmountInr <= 0) flagReasons.push('Missing or zero invoice total');
    }
    if (Array.isArray(extracted.missingFields) && extracted.missingFields.length > 0) {
      flagReasons.push(`Missing fields: ${extracted.missingFields.slice(0, 4).join(', ')}`);
    }

    const needsManualReview = confidenceScore < 75 || flagReasons.length > 0;
    const confidenceLevel = confidenceScore >= 85 ? 'High' : confidenceScore >= 75 ? 'Medium' : 'Low';

    res.json({
      extracted: {
        ...extracted,
        gstin: gstinClean,
        pan: panClean,
        confidenceScore,
      },
      confidenceScore,
      confidenceLevel,
      flagReasons: flagReasons.slice(0, 10),
      recommendedStatus: needsManualReview ? 'Flagged' : 'Pending Review',
      requiresHumanVerification: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document extraction failed';
    res.status(500).json({ error: message });
  }
});

// Deterministic GST ITC Reconciliation + AI Risk Summary
const gstReconSchema = z.object({
  clientName: z.string().min(1).max(160),
  period: z.string().min(1).max(30),
  purchaseRegister: z.array(
    z.object({
      invoiceNo: z.string(),
      gstin: z.string(),
      supplier: z.string(),
      taxableValue: z.number(),
      taxAmount: z.number(),
    })
  ),
  gstr2bData: z.array(
    z.object({
      invoiceNo: z.string(),
      gstin: z.string(),
      supplier: z.string(),
      taxableValue: z.number(),
      taxAmount: z.number(),
    })
  ),
});

app.post('/api/ai/reconcile-gst', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = gstReconSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GST reconciliation payload.' });
      return;
    }

    const { clientName, period, purchaseRegister, gstr2bData } = parsed.data;
    const gstr2bMap = new Map(
      gstr2bData.map((row) => [`${row.gstin.toUpperCase()}__${row.invoiceNo.toUpperCase()}`, row])
    );
    const prMap = new Map(
      purchaseRegister.map((row) => [`${row.gstin.toUpperCase()}__${row.invoiceNo.toUpperCase()}`, row])
    );

    const matched: Array<Record<string, unknown>> = [];
    const mismatched: Array<Record<string, unknown>> = [];
    const missingIn2B: Array<Record<string, unknown>> = [];
    const missingInBooks: Array<Record<string, unknown>> = [];

    for (const pr of purchaseRegister) {
      const key = `${pr.gstin.toUpperCase()}__${pr.invoiceNo.toUpperCase()}`;
      const match2B = gstr2bMap.get(key);
      if (!match2B) {
        missingIn2B.push(pr);
      } else if (Math.abs(pr.taxAmount - match2B.taxAmount) > 1) {
        mismatched.push({
          invoiceNo: pr.invoiceNo,
          gstin: pr.gstin,
          supplier: pr.supplier,
          booksTax: pr.taxAmount,
          portalTax: match2B.taxAmount,
          difference: Number((pr.taxAmount - match2B.taxAmount).toFixed(2)),
        });
      } else {
        matched.push(pr);
      }
    }

    for (const b2 of gstr2bData) {
      const key = `${b2.gstin.toUpperCase()}__${b2.invoiceNo.toUpperCase()}`;
      if (!prMap.has(key)) {
        missingInBooks.push(b2);
      }
    }

    const totalItcBooks = purchaseRegister.reduce((s, r) => s + r.taxAmount, 0);
    const totalItc2B = gstr2bData.reduce((s, r) => s + r.taxAmount, 0);
    const itcAtRisk =
      missingIn2B.reduce((s, r) => s + Number(r.taxAmount || 0), 0) +
      mismatched.reduce((s, r) => s + Math.max(0, Number(r.difference || 0)), 0);

    let aiAdvice = '';
    if (process.env.GEMINI_API_KEY) {
      const ai = getGeminiClient();
      const aiResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Summarize GST ITC reconciliation for ${clientName} (${period}):
- Matched invoices: ${matched.length}
- Missing in GSTR-2B: ${missingIn2B.length} (Tax at risk: INR ${itcAtRisk})
- Value mismatches: ${mismatched.length}
- Unrecorded in Books (present in 2B): ${missingInBooks.length}
Provide concise Section 16(2)(aa) action steps and a short vendor follow-up draft for CA review.`,
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      aiAdvice = aiResp.text || '';
    }

    res.json({
      summary: {
        totalItcBooks,
        totalItc2B,
        itcAtRisk,
        matchedCount: matched.length,
        missingIn2BCount: missingIn2B.length,
        mismatchedCount: mismatched.length,
        missingInBooksCount: missingInBooks.length,
      },
      matched,
      mismatched,
      missingIn2B,
      missingInBooks,
      aiAdvice,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'GST reconciliation failed';
    res.status(500).json({ error: message });
  }
});

// Indian Income Tax Old vs New Regime Calculator + AI Advisory
const taxComputeSchema = z.object({
  clientName: z.string().min(1).max(160),
  grossIncome: z.number().min(0).max(1_000_000_000),
  salaried: z.boolean(),
  deduction80C: z.number().min(0).max(500_000),
  deduction80D: z.number().min(0).max(200_000),
  homeLoanInterest: z.number().min(0).max(1_000_000),
  otherDeductions: z.number().min(0).max(10_000_000),
  ageBracket: z.enum(['below_60', 'senior_60_80', 'super_senior_80_plus']),
  includeAiNote: z.boolean().optional(),
});

app.post('/api/ai/compute-tax', verifyFirebaseToken, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = taxComputeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tax computation inputs.' });
      return;
    }

    const comparison = compareIndianTaxRegimes(parsed.data);
    let aiWorkingNote = '';

    if (parsed.data.includeAiNote && process.env.GEMINI_API_KEY) {
      const ai = getGeminiClient();
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Draft a brief CA review note for ${parsed.data.clientName} comparing Old Regime (Tax INR ${comparison.oldRegime.totalTaxLiability}) vs New Regime u/s 115BAC (Tax INR ${comparison.newRegime.totalTaxLiability}). Recommended: ${comparison.recommendedRegime} saving INR ${comparison.estimatedSavings}. Mention documents needed (Form 16, AIS, 26AS, 80C/80D proofs if Old Regime).`,
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      aiWorkingNote = resp.text || '';
    }

    res.json({ comparison, aiWorkingNote });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tax computation failed';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CA360 AI server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CA360 AI server:', err);
  process.exit(1);
});

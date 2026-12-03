"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
} from "lucide-react";
import type { LlmSettingsView, Locale } from "@/lib/types";
import { t } from "@/lib/i18n";
import { SUMMARY_MODELS } from "@/lib/models";

type Toast = { kind: "success" | "error"; message: string } | null;

export function SettingsForm({
  initialSettings,
  locale,
}: {
  initialSettings: LlmSettingsView;
  locale: Locale;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(initialSettings.model);
  const [discoveryModel, setDiscoveryModel] = useState(initialSettings.discoveryModel);
  const [agentModel, setAgentModel] = useState(initialSettings.agentModel);
  const [summaryMode, setSummaryMode] = useState(initialSettings.summaryMode);
  const [monthlySummaryLimit, setMonthlySummaryLimit] = useState(initialSettings.monthlySummaryLimit);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  async function save() {
    setSaving(true);
    setToast(null);
    try {
      const response = await fetch("/api/settings/llm", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          model,
          discoveryModel,
          agentModel,
          summaryMode,
          monthlySummaryLimit,
        }),
      });
      const data = (await response.json()) as LlmSettingsView & { error?: { code?: string; message?: string } };
      if (!response.ok) {
        setToast({
          kind: "error",
          message: data.error?.code === "invalid_key" ? t(locale, "settingsInvalidKey") : data.error?.message ?? t(locale, "errorGeneric"),
        });
        return;
      }
      setSettings(data);
      setSummaryMode(data.summaryMode);
      setMonthlySummaryLimit(data.monthlySummaryLimit);
      setApiKey("");
      setShowKey(false);
      setToast({ kind: "success", message: apiKey.trim() ? t(locale, "settingsKeyUpdated") : t(locale, "settingsModelsUpdated") });
    } catch {
      setToast({ kind: "error", message: t(locale, "errorGeneric") });
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    setToast(null);
    try {
      const response = await fetch("/api/settings/llm/test", { method: "POST" });
      const data = (await response.json()) as LlmSettingsView & { error?: { code?: string; message?: string } };
      if (!response.ok) {
        setToast({ kind: "error", message: data.error?.code === "invalid_key" ? t(locale, "settingsInvalidKey") : data.error?.message ?? t(locale, "connectionError") });
        return;
      }
      setSettings(data);
      setToast({ kind: "success", message: t(locale, "connectionOk") });
    } catch {
      setToast({ kind: "error", message: t(locale, "connectionError") });
    } finally {
      setTesting(false);
    }
  }

  const statusTone =
    settings.providerStatus === "healthy" ? "var(--success)" : settings.providerStatus === "blocked" ? "var(--danger)" : "var(--warning)";

  return (
    <div className="container-page max-w-3xl py-6 pb-28 md:py-9">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t(locale, "settingsTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t(locale, "settingsSubtitle")}</p>
      </div>

      {toast ? (
        <div
          className={`mt-4 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            toast.kind === "success"
              ? "border-[color-mix(in_srgb,var(--success)_25%,var(--border))] bg-[var(--success-soft)] text-[var(--success)]"
              : "border-[color-mix(in_srgb,var(--danger)_25%,var(--border))] bg-[var(--danger-soft)] text-[var(--danger)]"
          }`}
        >
          {toast.kind === "success" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <AlertTriangle size={14} className="mt-0.5 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      ) : null}

      <section className="surface mt-5 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <KeyRound size={17} />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t(locale, "llmProvider")}</h2>
              <p className="text-xs text-[var(--muted)]">{t(locale, "llmProviderValue")}</p>
            </div>
          </div>
          <span className="chip" style={{ color: statusTone, borderColor: `color-mix(in srgb, ${statusTone} 25%, var(--border))` }}>
            <ShieldCheck size={12} />
            {settings.providerStatus === "healthy" ? t(locale, "providerHealthy") : settings.providerStatus === "degraded" ? t(locale, "providerDegraded") : t(locale, "providerBlocked")}
          </span>
        </div>

        <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--muted)]">
              {settings.keySource === "database" ? t(locale, "usingStoredKey") : settings.keySource === "environment" ? t(locale, "usingEnvKey") : t(locale, "missingKey")}
            </span>
            <span className="mono text-[var(--text)]">{settings.maskedKey}</span>
          </div>
          {settings.lastValidatedAt ? (
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {t(locale, "connectionOk")} · {new Date(settings.lastValidatedAt).toLocaleString(locale === "fa" ? "fa-IR" : "en-US")}
            </p>
          ) : null}
          {settings.providerMessage ? <p className="mt-1 text-[11px] text-[var(--danger)]">{settings.providerMessage}</p> : null}
        </div>

        <label className="label mt-4" htmlFor="api-key">{t(locale, "apiKey")}</label>
        <div className="relative">
          <input
            id="api-key"
            type={showKey ? "text" : "password"}
            className="input pe-11"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={t(locale, "apiKeyPlaceholder")}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="icon-btn absolute inset-y-0 end-1 my-auto"
            onClick={() => setShowKey((value) => !value)}
            aria-label={showKey ? "Hide API key" : "Show API key"}
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <p className="hint mt-1">{t(locale, "apiKeyHint")}</p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={test} disabled={testing || settings.keySource === "missing"}>
            {testing ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
            {testing ? t(locale, "testing") : t(locale, "testConnection")}
          </button>
        </div>
      </section>

      <section className="surface mt-4 p-4 md:p-5">
        <h2 className="text-sm font-semibold">{t(locale, "models")}</h2>
        <div className="mt-4 grid gap-4">
          <ModelField id="model" label={t(locale, "model")} value={model} onChange={setModel} />
          <ModelField id="discovery-model" label={t(locale, "discoveryModel")} value={discoveryModel} onChange={setDiscoveryModel} />
          <ModelField id="agent-model" label={t(locale, "agentModel")} value={agentModel} onChange={setAgentModel} />
        </div>
        <p className="hint mt-3">
          MiMo V2.6 Flash is the default for discovery summaries and the Pi Agent. Agent thinking level is fixed at medium in this demo.
        </p>
      </section>

      <section className="surface mt-4 p-4 md:p-5">
        <h2 className="text-sm font-semibold">{t(locale, "summaryGeneration")}</h2>
        <p className="hint mt-1">{t(locale, "summaryGenerationHint")}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="summary-mode">{t(locale, "summaryMode")}</label>
            <select id="summary-mode" className="select" value={summaryMode} onChange={(event) => setSummaryMode(event.target.value as "manual" | "automatic")}>
              <option value="manual">{t(locale, "summaryManualMode")}</option>
              <option value="automatic">{t(locale, "summaryAutomaticMode")}</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="summary-monthly-limit">{t(locale, "monthlySummaryLimit")}</label>
            <input id="summary-monthly-limit" className="input" type="number" min={0} max={5000} step={1} value={monthlySummaryLimit} onChange={(event) => setMonthlySummaryLimit(Math.max(0, Math.min(5000, Number(event.target.value) || 0)))} />
            <p className="hint mt-1">{t(locale, "monthlySummaryUsage")}: {settings.monthlySummaryUsed} / {monthlySummaryLimit}; {t(locale, "monthlySummaryReserved")}: {settings.monthlySummaryReserved}; {t(locale, "summaryTokensUsed")}: {settings.monthlySummaryTokens}</p>
          </div>
        </div>
      </section>

      <div className="mt-4 flex justify-end">
        <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={save} disabled={saving}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {saving ? t(locale, "saving") : t(locale, "save")}
        </button>
      </div>
    </div>
  );
}

function ModelField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(event) => onChange(event.target.value)}>
        {SUMMARY_MODELS.map((model) => <option key={model} value={model}>{model}</option>)}
      </select>
    </div>
  );
}

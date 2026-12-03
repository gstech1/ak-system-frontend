"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock3, Eye, ImagePlus, Monitor, RotateCcw, Save, Smartphone, Upload, X } from "lucide-react";
import { getAuthHeaders } from "@/lib/api";
import { getCurrentAuthUser } from "@/lib/current-user";

type PageKey = "home" | "products" | "projects" | "about";
type PageValues = Record<string, string>;
type Version = { id: string; revision: number; versionType: string; createdAt: string; createdBy: string; role: string };
type EditorState = { pageKey: PageKey; revision: number; draft: PageValues; published: PageValues; versions: Version[] };
type EditorMessage = { type?: string; pageKey?: PageKey; itemKey?: string; itemType?: "text" | "image"; label?: string; value?: string };

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001").replace(/\/+$/, "");
const WEBSITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://suntreemyanmar.com").replace(/\/+$/, "");
const PAGES: { key: PageKey; label: string; path: string }[] = [
  { key: "home", label: "ပင်မစာမျက်နှာ", path: "/" },
  { key: "products", label: "ထုတ်ကုန်စာမျက်နှာ", path: "/products" },
  { key: "projects", label: "လုပ်ငန်းစီမံကိန်းများ", path: "/projects" },
  { key: "about", label: "ကုမ္ပဏီအကြောင်း", path: "/about/company-profile" },
];

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(getAuthHeaders());
  if (init?.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${url}`, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.message;
    throw new Error(Array.isArray(detail) ? detail.join(" ") : detail || "တောင်းဆိုမှု မအောင်မြင်ပါ။");
  }
  return body as T;
}

export default function PageEditor() {
  const [pageKey, setPageKey] = useState<PageKey>("home");
  const [state, setState] = useState<EditorState | null>(null);
  const [values, setValues] = useState<PageValues>({});
  const [selected, setSelected] = useState<EditorMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [mobile, setMobile] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const isAdmin = getCurrentAuthUser()?.role === "ADMIN";
  const selectedPage = useMemo(() => PAGES.find((page) => page.key === pageKey)!, [pageKey]);
  const hasChanges = JSON.stringify(values) !== JSON.stringify(state?.draft ?? {});

  const load = useCallback(async (key: PageKey) => {
    setBusy(true); setMessage(""); setSelected(null);
    try {
      const next = await request<EditorState>(`/website-cms/pages/${key}/manage`);
      setState(next);
      setValues(Object.keys(next.draft).length ? next.draft : next.published);
    } catch (error) { setMessage(error instanceof Error ? error.message : "စာမျက်နှာအချက်အလက် မရနိုင်ပါ။"); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(pageKey); }, [pageKey, load]);

  const sendValues = useCallback((next: PageValues) => {
    const target = frame.current?.contentWindow;
    if (target) target.postMessage({ type: "WEBSITE_EDITOR_SET_CONTENT", pageKey, values: next }, WEBSITE_URL);
  }, [pageKey]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<EditorMessage>) => {
      if (event.origin !== WEBSITE_URL || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "WEBSITE_EDITOR_READY") sendValues(values);
      if (event.data?.type === "WEBSITE_EDITOR_SELECT" && event.data.pageKey === pageKey) setSelected(event.data);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pageKey, sendValues, values]);

  function changeValue(value: string) {
    if (!selected?.itemKey) return;
    const next = { ...values, [selected.itemKey]: value };
    setValues(next);
    sendValues(next);
  }

  async function upload(file?: File) {
    if (!file || !selected?.itemKey) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setMessage("JPG, PNG သို့မဟုတ် WebP ပုံ၊ 5 MB အောက်ကို ရွေးပါ။"); return;
    }
    setBusy(true); setMessage("");
    try {
      const form = new FormData(); form.append("file", file);
      const response = await fetch(`${API_URL}/website-cms/uploads`, { method: "POST", headers: getAuthHeaders(), body: form });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "ပုံတင်မရပါ။");
      changeValue(body.path);
      setMessage("ပုံကို draft ထဲထည့်ပြီးပါပြီ။ Public site ပြောင်းဖို့ Admin က Publish လုပ်ရပါမယ်။");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ပုံတင်မရပါ။"); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    if (!state) return;
    setBusy(true); setMessage("");
    try { await request(`/website-cms/pages/${pageKey}/draft`, { method: "PATCH", body: JSON.stringify({ revision: state.revision, values }) }); await load(pageKey); setMessage("မူကြမ်းသိမ်းပြီးပါပြီ။ Public website မပြောင်းသေးပါ။"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "မူကြမ်းသိမ်းမရပါ။"); }
    finally { setBusy(false); }
  }

  async function publish() {
    if (!state || !isAdmin) return;
    if (!window.confirm("ဒီမူကြမ်းကို public website ပေါ်တင်မလား?")) return;
    setBusy(true); setMessage("");
    try { await request(`/website-cms/pages/${pageKey}/publish`, { method: "POST", body: JSON.stringify({ revision: state.revision }) }); await load(pageKey); setMessage("Website ပေါ်တင်ပြီးပါပြီ။"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Publish မအောင်မြင်ပါ။"); }
    finally { setBusy(false); }
  }

  async function restore(version: Version) {
    if (!state || !window.confirm(`Revision ${version.revision} ကို draft အဖြစ် ပြန်ယူမလား?`)) return;
    setBusy(true); setMessage("");
    try { await request(`/website-cms/pages/${pageKey}/restore/${version.id}`, { method: "POST", body: JSON.stringify({ revision: state.revision }) }); await load(pageKey); setMessage("ရွေးထားသော version ကို draft အဖြစ် ပြန်ယူပြီးပါပြီ။"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Version ပြန်ယူမရပါ။"); }
    finally { setBusy(false); }
  }

  const previewUrl = `${WEBSITE_URL}${selectedPage.path}${selectedPage.path.includes("?") ? "&" : "?"}siteEditorPreview=1`;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-slate-100 p-4 text-slate-900 md:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5 shadow-sm">
        <div><p className="text-sm font-semibold text-emerald-700">Suntree Myanmar Website</p><h1 className="mt-1 text-2xl font-bold">စာမျက်နှာကို တိုက်ရိုက်ပြင်ရန်</h1><p className="mt-1 text-sm text-slate-500">စာသား သို့မဟုတ် ပုံကို preview ထဲမှာနှိပ်ပြီး ပြင်ပါ။ Save သည် draft သာဖြစ်ပြီး public site ကို မပြောင်းပါ။</p></div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !state} onClick={() => void saveDraft()} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"><Save size={16}/> Draft သိမ်းရန်</button>
          {isAdmin && <button disabled={busy || !state || !Object.keys(values).length} onClick={() => void publish()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50"><Check size={16}/> Publish</button>}
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 shadow-sm">
        <label className="flex items-center gap-3 text-sm font-semibold">စာမျက်နှာရွေးရန်<select value={pageKey} onChange={(event) => setPageKey(event.target.value as PageKey)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">{PAGES.map((page) => <option key={page.key} value={page.key}>{page.label}</option>)}</select></label>
        <div className="flex gap-2"><button onClick={() => setMobile(false)} aria-label="Desktop preview" className={`rounded-lg p-2 ${!mobile ? "bg-emerald-100 text-emerald-800" : "border"}`}><Monitor size={18}/></button><button onClick={() => setMobile(true)} aria-label="Mobile preview" className={`rounded-lg p-2 ${mobile ? "bg-emerald-100 text-emerald-800" : "border"}`}><Smartphone size={18}/></button><button onClick={() => setShowHistory((open) => !open)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><Clock3 size={16}/> Version များ</button></div>
      </div>

      {message && <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}<button onClick={() => setMessage("")} aria-label="ပိတ်ရန်"><X size={16}/></button></div>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="overflow-hidden rounded-xl border bg-slate-200 p-3 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-sm text-slate-600"><Eye size={16}/> Preview · {selectedPage.label}</div>
          <div className={`mx-auto overflow-hidden rounded-lg bg-white shadow ${mobile ? "w-[390px] max-w-full" : "w-full"}`}>
            <iframe ref={frame} key={pageKey} title={`${selectedPage.label} preview`} src={previewUrl} onLoad={() => sendValues(values)} className={`block border-0 ${mobile ? "h-[760px]" : "h-[calc(100vh-15rem)] min-h-[600px]"}`} style={{ width: "100%" }} />
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <h2 className="font-bold">ရွေးထားသောအရာ</h2>
            {!selected ? <p className="mt-3 text-sm leading-6 text-slate-500">Preview ထဲက စာသား သို့မဟုတ် ပုံကိုနှိပ်ပါ။ မရွေးရသေးပါ။</p> : <>
              <p className="mt-2 text-xs text-slate-500">{selected.label}{selected.itemType === "image" ? " · ပုံ" : " · စာသား"}</p>
              {selected.itemType === "image" ? <>
                {values[selected.itemKey!] && <img src={values[selected.itemKey!].startsWith("/") ? `${API_URL}${values[selected.itemKey!]}` : values[selected.itemKey!]} alt="ရွေးထားသောပုံ" className="mt-3 max-h-40 w-full rounded-lg border object-contain"/>}
                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-sm font-semibold text-emerald-800"><ImagePlus size={17}/> ပုံအသစ်ရွေးရန်<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void upload(event.target.files?.[0])}/></label>
              </> : <textarea value={values[selected.itemKey!] ?? selected.value ?? ""} onChange={(event) => changeValue(event.target.value)} maxLength={5000} rows={6} className="mt-3 w-full rounded-lg border border-slate-300 p-3 text-sm leading-6 outline-none focus:border-emerald-600"/>}
              <p className="mt-2 text-xs text-slate-500">{selected.itemType === "image" ? "JPG/PNG/WebP · 5 MB အထိ" : `${(values[selected.itemKey!] ?? "").length}/5000`}</p>
            </>}
          </section>
          <section className="rounded-xl border bg-white p-4 text-sm shadow-sm"><h2 className="font-bold">အခြေအနေ</h2><p className="mt-2 text-slate-600">လက်ရှိ version: {state?.revision ?? "—"}</p><p className="mt-1 text-slate-600">မူကြမ်းပြင်ဆင်မှု: {hasChanges ? "မသိမ်းရသေး" : "သိမ်းပြီး"}</p><p className="mt-2 leading-6 text-slate-500">{isAdmin ? "Admin သည် draft သိမ်းပြီးနောက် Publish လုပ်နိုင်သည်။" : "သင်ပြင်ဆင်ချက်ကို draft သိမ်းနိုင်သည်။ Public site ပေါ်တင်ရန် Admin လိုအပ်သည်။"}</p></section>
          {showHistory && <section className="rounded-xl border bg-white p-4 shadow-sm"><h2 className="font-bold">Version history</h2><div className="mt-3 max-h-80 space-y-2 overflow-auto">{state?.versions.length ? state.versions.map((version) => <div key={version.id} className="rounded-lg border p-3 text-xs"><div className="flex justify-between gap-2"><b>Rev {version.revision} · {version.versionType}</b><button disabled={busy} onClick={() => void restore(version)} className="inline-flex items-center gap-1 text-emerald-800"><RotateCcw size={13}/> ပြန်ယူ</button></div><p className="mt-1 text-slate-500">{version.createdBy} ({version.role}) · {new Date(version.createdAt).toLocaleString()}</p></div>) : <p className="text-slate-500">Version မရှိသေးပါ။</p>}</div></section>}
          {busy && <p className="text-center text-sm text-slate-500"><Upload className="mr-1 inline" size={15}/> လုပ်ဆောင်နေသည်…</p>}
        </aside>
      </div>
    </main>
  );
}

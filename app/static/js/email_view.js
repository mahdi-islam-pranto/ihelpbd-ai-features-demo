/* AI Email Agent: result view (Renderers["email-agent"]) and a small shared kit
 * (window.EmailKit) used by the input panel (email_input.js).
 * Response contract: api_docs/email_agent.md */
(function () {
  "use strict";
  const { esc, icon } = window.UI;

  // ------------------------------------------------------------------ kit
  const CRM = [
    { key: "previous_emails", label: "Emails", one: "email", ic: "mail", tone: "teal", sum: "email_summary", top: "previous_email_summary" },
    { key: "previous_call_transcripts", label: "Calls", one: "call", ic: "phone", tone: "indigo", sum: "call_summary", top: "previous_call_summary" },
    { key: "previous_messages", label: "Messages", one: "message", ic: "chat", tone: "green", sum: "message_summary", top: "previous_message_summary" },
    { key: "previous_tasks", label: "Tasks", one: "task", ic: "checksq", tone: "amber", sum: "task_summary", top: "previous_tasks_summary" },
    { key: "previous_followups", label: "Follow-ups", one: "follow-up", ic: "repeat", tone: "violet", sum: "followup_summary", top: "previous_followups_summary" },
    { key: "previous_notes", label: "Notes", one: "note", ic: "note", tone: "slate", sum: "notes_summary", top: "previous_notes_summary" },
  ];
  const crmCount = (lead) => CRM.reduce((n, c) => n + (Array.isArray(lead?.[c.key]) ? lead[c.key].length : 0), 0);

  const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
  const avatar = (name, size = "") => `<span class="em-av ${size}" style="--h:${hue(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
  const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";
  const human = (k) => String(k).replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  const fmtDay = (v) => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? new Date(`${v}T00:00:00`) : null;
    return d && !isNaN(d) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : String(v || "");
  };
  const STATUS_TONE = { hot: "red", warm: "amber", cold: "blue", customer: "green", "closed - lost": "slate" };
  const statusTone = (s) => STATUS_TONE[String(s || "").toLowerCase()] || "slate";

  // one CRM record (object or plain string) -> card html
  function recordCard(c, r) {
    if (typeof r === "string") return `<div class="em-rec t-${c.tone}"><p>${esc(r)}</p></div>`;
    const date = r.date || r.due || "";
    const who = r.from ? `${r.from}${r.channel ? ` · ${r.channel}` : ""}` : r.channel || r.type || "";
    const title = r.subject || r.title || r.type || "";
    const text = r.body || r.text || r.transcript || r.note || "";
    const status = r.status ? `<span class="em-pill p-${/overdue|due today/i.test(r.status) ? "red" : /complete|done/i.test(r.status) ? "green" : "slate"}">${esc(r.status)}</span>` : "";
    const known = new Set(["date", "due", "from", "channel", "subject", "title", "type", "body", "text", "transcript", "note", "status"]);
    const extra = Object.entries(r).filter(([k, v]) => !known.has(k) && v !== "" && v != null);
    return `<div class="em-rec t-${c.tone}">
      <div class="em-rec-head">${date ? `<span class="em-rec-date">${esc(fmtDay(date))}</span>` : ""}${who && title !== who ? `<span class="muted">${esc(who)}</span>` : ""}${status}</div>
      ${title ? `<b>${esc(title)}</b>` : ""}
      ${text ? `<p class="${r.transcript ? "em-transcript" : ""}">${esc(text)}</p>` : ""}
      ${extra.map(([k, v]) => `<small class="muted">${esc(human(k))}: ${esc(typeof v === "object" ? JSON.stringify(v) : v)}</small>`).join("")}
    </div>`;
  }

  // Everything the AI will read about a lead (drawer content)
  function crmHistory(lead) {
    const details = lead.lead_details && typeof lead.lead_details === "object" ? lead.lead_details : {};
    const val = (v) => Array.isArray(v) ? v.map((x) => `<span class="em-pill p-slate">${esc(x)}</span>`).join(" ") : esc(String(v));
    return `
      ${Object.keys(details).length ? `<div class="em-kv">${Object.entries(details).map(([k, v]) =>
        `<div><small>${esc(human(k))}</small><span>${val(v)}</span></div>`).join("")}</div>` : ""}
      ${CRM.map((c) => {
        const items = Array.isArray(lead[c.key]) ? lead[c.key] : [];
        return `<section class="em-hsec">
          <h5 class="t-${c.tone}">${icon(c.ic, 13)} ${c.label} <span class="count">${items.length}</span></h5>
          ${items.length ? items.map((r) => recordCard(c, r)).join("") : `<p class="muted small">No ${c.label.toLowerCase()} recorded.</p>`}
        </section>`;
      }).join("")}`;
  }

  const drawer = {
    get el() { return document.getElementById("emDrawer"); },
    open(titleHtml, bodyHtml) {
      const d = this.el;
      if (!d) return;
      d.querySelector("#emDrawerTitle").innerHTML = titleHtml;
      d.querySelector("#emDrawerBody").innerHTML = bodyHtml;
      d.hidden = false;
      requestAnimationFrame(() => d.classList.add("open"));
      this.prevFocus = document.activeElement;
      d.querySelector("[data-close].icon-btn")?.focus();
    },
    close() {
      const d = this.el;
      if (!d || d.hidden) return;
      d.classList.remove("open");
      setTimeout(() => { d.hidden = true; }, 200);
      this.prevFocus?.focus?.();
    },
  };
  document.addEventListener("click", (e) => { if (e.target.closest("#emDrawer [data-close]")) drawer.close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") drawer.close(); });

  // ------------------------------------------------------------------ sending helpers
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  const ascii = (s) => /^[\x20-\x7e]*$/.test(s);
  const mime = (s) => (ascii(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

  function emlFile(to, subject, body) {
    const toHdr = to.email ? `${to.name ? `${ascii(to.name) ? `"${to.name.replace(/"/g, "")}"` : mime(to.name)} ` : ""}<${to.email}>` : "";
    const headers = [`Subject: ${mime(subject)}`, "X-Unsent: 1", "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64"];
    if (toHdr) headers.unshift(`To: ${toHdr}`);
    return `${headers.join("\r\n")}\r\n\r\n${b64(body.replace(/\r?\n/g, "\r\n")).replace(/.{76}/g, "$&\r\n")}`;
  }

  const composeUrl = {
    gmail: (to, s, b) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`,
    outlook: (to, s, b) => `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to)}&subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`,
    mailto: (to, s, b) => `mailto:${encodeURIComponent(to).replace(/%40/g, "@")}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`,
  };

  window.EmailKit = { CRM, crmCount, avatar, initials, firstName, fmtDay, statusTone, crmHistory, drawer, human };

  // ------------------------------------------------------------------ result view
  const STEP = {
    LeadAnalysis: { label: "Lead analysis", ic: "search", tone: "violet", what: "Read the CRM history and built the lead profile" },
    EmailDraft: { label: "Draft", ic: "note", tone: "teal", what: "Wrote the email" },
    EmailEvaluation: { label: "Review", ic: "checksq", tone: "amber", what: "Scored the draft and checked it against the brief" },
  };
  const PH_RE = /\[[^\]\n]{2,60}\]/g;

  const scoreTone = (s) => (s >= 8 ? "green" : s >= 6 ? "amber" : "red");
  function scoreDial(score) {
    const s = Math.max(0, Math.min(10, Number(score) || 0));
    const r = 22, c = 2 * Math.PI * r;
    return `<div class="em-dial s-${scoreTone(s)}">
      <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true">
        <circle cx="26" cy="26" r="${r}" class="bg"/><circle cx="26" cy="26" r="${r}" class="fg" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-offset="${c * (1 - s / 10)}"/>
      </svg><span><b>${esc(s)}</b><small>/10</small></span></div>`;
  }

  // "Issues:\n- a\n\nHow to fix:\n..." -> {issues: [], fix: ""}
  function parseFeedback(text) {
    const t = String(text || "").trim();
    if (!t) return null;
    const m = t.match(/issues:\s*([\s\S]*?)(?:\n\s*how to fix:\s*([\s\S]*))?$/i);
    if (!m) return { issues: [], fix: t, raw: t };
    const issues = m[1].split(/\n/).map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
    return { issues, fix: (m[2] || "").trim(), raw: t };
  }

  const ulist = (items, cls = "") => `<ul class="em-list ${cls}">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => String(x ?? "").trim()) : []);

  function insightCard(title, ic, tone, items, opts = {}) {
    if (!items.length && !opts.always) return "";
    return `<div class="em-icard t-${tone} ${opts.cls || ""}">
      <h5>${icon(ic, 13)} ${esc(title)} ${items.length ? `<span class="count">${items.length}</span>` : ""}${opts.badge || ""}</h5>
      ${items.length ? ulist(items) : `<p class="muted small">${esc(opts.empty || "None recorded")}</p>`}</div>`;
  }

  function sentimentTone(s) {
    const t = String(s || "").toLowerCase();
    if (/negative|frustrat|unhappy|angry|dissatisf/.test(t)) return { tone: "red", ic: "frown" };
    if (/^positive|happy|enthusias|keen|interested|very positive/.test(t)) return { tone: "green", ic: "smile" };
    return { tone: "amber", ic: "meh" };
  }

  function insightsTab(d) {
    const la = d.lead_analysis || {};
    const sent = sentimentTone(la.lead_sentiment);
    const top = [
      la.lead_sentiment && { label: "Lead sentiment", ic: sent.ic, tone: sent.tone, text: la.lead_sentiment },
      la.relationship_stage && { label: "Relationship stage", ic: "layers", tone: "indigo", text: la.relationship_stage },
      la.last_interaction && { label: "Last interaction", ic: "clock", tone: "teal", text: la.last_interaction },
    ].filter(Boolean);
    const owedTo = arr(la.commitments_owed_to_lead), owedBy = arr(la.commitments_owed_by_lead);
    return `<div class="em-ins">
      ${top.length ? `<div class="em-ins-top">${top.map((t) => `
        <div class="em-itop t-${t.tone}"><span class="em-itop-ic">${icon(t.ic, 15)}</span><div><small>${esc(t.label)}</small><p>${esc(t.text)}</p></div></div>`).join("")}</div>` : ""}
      ${la.recommended_email_angle ? `<div class="em-angle">${icon("bulb", 15)}<div><small>Recommended angle</small><p>${esc(la.recommended_email_angle)}</p></div></div>` : ""}
      <div class="em-igrid">
        ${insightCard("Needs & pain points", "flame", "rose", arr(la.needs_and_pain_points))}
        ${insightCard("Objections & concerns", "alert", "amber", arr(la.objections_or_concerns))}
        ${insightCard("Key facts", "pin", "indigo", arr(la.key_facts))}
        ${owedTo.length || owedBy.length ? `<div class="em-icard t-teal"><h5>${icon("handshake", 13)} Open commitments</h5>
          <div class="em-owed"><small>We owe the lead</small>${owedTo.length ? ulist(owedTo) : `<p class="muted small">Nothing open</p>`}</div>
          <div class="em-owed"><small>The lead owes us</small>${owedBy.length ? ulist(owedBy) : `<p class="muted small">Nothing open</p>`}</div></div>` : ""}
        ${insightCard("Internal only: never share", "lock", "red", arr(la.internal_only_info), { cls: "em-secret", badge: `<span class="em-pill p-red">kept out of the email</span>` })}
        ${insightCard("Things to avoid", "x", "slate", arr(la.things_to_avoid))}
      </div>
      ${la.interaction_timeline ? `<div class="em-icard t-slate em-wide"><h5>${icon("history", 13)} Interaction timeline</h5><p>${esc(la.interaction_timeline)}</p></div>` : ""}
      <div class="em-reads"><h5>${icon("eye", 13)} What the agent read</h5>
        ${CRM.map((c) => {
          const t = la[c.sum] || d[c.top];
          return t ? `<div class="em-read t-${c.tone}"><span class="em-read-ic">${icon(c.ic, 13)}</span><div><b>${c.label}</b><p>${esc(t)}</p></div></div>` : "";
        }).join("")}
      </div>
    </div>`;
  }

  function pipelineTab(d) {
    const meta = (d.openai_api_metadata || []).filter((m) => m && typeof m === "object");
    if (!meta.length) return `<p class="empty-note">No pipeline details in this response.</p>`;
    const counter = {};
    const tok = (m) => m.token_usage || {};
    const max = Math.max(1, ...meta.map((m) => tok(m).total_tokens || 0));
    const total = meta.reduce((n, m) => n + (tok(m).total_tokens || 0), 0);
    const reasoning = meta.reduce((n, m) => n + ((tok(m).completion_tokens_details || {}).reasoning_tokens || 0), 0);
    const cached = meta.reduce((n, m) => n + ((tok(m).prompt_tokens_details || {}).cached_tokens || 0), 0);
    const models = [...new Set(meta.map((m) => m.model_name).filter(Boolean))];
    const rows = meta.map((m, i) => {
      const st = STEP[m.step] || { label: human(m.step || "Step"), ic: "cpu", tone: "slate", what: "" };
      counter[m.step] = (counter[m.step] || 0) + 1;
      const n = counter[m.step];
      const multi = meta.filter((x) => x.step === m.step).length > 1;
      const t = tok(m);
      const last = i === meta.length - 1;
      let what = st.what;
      if (m.step === "EmailEvaluation") what = last ? (d.evaluation === "approved" ? `Approved the draft (${d.evaluation_score}/10)` : `Final score ${d.evaluation_score}/10: best draft kept`) : "Sent the draft back with feedback";
      if (m.step === "EmailDraft" && n > 1) what = "Rewrote the email using the reviewer's feedback";
      return `<li class="em-pstep t-${st.tone}" style="--i:${i}">
        <span class="em-pdot">${icon(st.ic, 13)}</span>
        <div class="em-pmain">
          <div class="em-phead"><b>${esc(st.label)}${multi ? ` #${n}` : ""}</b><span class="muted">${esc(what)}</span></div>
          <div class="em-pbar"><i data-w="${((t.total_tokens || 0) / max) * 100}%"></i></div>
          <small class="muted">${(t.prompt_tokens || 0).toLocaleString()} in · ${(t.completion_tokens || 0).toLocaleString()} out${(t.completion_tokens_details || {}).reasoning_tokens ? ` · ${(t.completion_tokens_details.reasoning_tokens).toLocaleString()} reasoning` : ""}</small>
        </div>
        <span class="em-ptok">${(t.total_tokens || 0).toLocaleString()}</span>
      </li>`;
    }).join("");
    return `
      <div class="em-pkpis">
        <div><small>Steps</small><b>${meta.length}</b></div>
        <div><small>Review rounds</small><b>${esc(d.evaluation_attempts ?? "–")}</b></div>
        <div><small>Total tokens</small><b>${total.toLocaleString()}</b></div>
        <div><small>Reasoning / cached</small><b>${reasoning.toLocaleString()} / ${cached.toLocaleString()}</b></div>
      </div>
      <ol class="em-pipe">${rows}</ol>
      ${models.length ? `<p class="muted small em-pmodel">${icon("cpu", 12)} Model: ${models.map(esc).join(", ")}</p>` : ""}`;
  }

  window.Renderers = window.Renderers || {};
  window.Renderers["email-agent"] = (d, rctx) => {
    const body = rctx.input?.body || {};
    const lead = body.lead_infos || {};
    const sender = body.sender_info || {};
    const em = d.generated_email || {};
    const isCustom = (d.email_type || body.email_type) === "customized";
    const la = d.lead_analysis || {};
    const hasInsights = isCustom && Object.keys(la).length > 0;
    const approved = String(d.evaluation || "").toLowerCase() === "approved";
    const score = d.evaluation_score;
    const attempts = d.evaluation_attempts || 1;
    const fb = parseFeedback(d.evaluation_feedback);
    const points = arr(em.crm_points_used);
    const aiSubject = String(em.subject || "");
    const aiBody = String(em.full_email || [em.greeting, em.body, em.call_to_action, [em.closing, em.signature].filter(Boolean).join("\n")].filter(Boolean).join("\n\n"));
    const runId = rctx.payload?.run_id;
    const storeKey = runId ? `email-agent:draft:${runId}` : null;
    const toLine = lead.contact_email ? `${lead.email_receiver || ""} <${lead.contact_email}>` : lead.email_receiver || "";
    const chips = [
      isCustom ? `<span class="em-pill p-teal">${icon("sparkles", 10)} Customized</span>` : `<span class="em-pill p-slate">${icon("mail", 10)} General</span>`,
      body.email_tone && `<span class="em-pill p-slate">${esc(body.email_tone)}</span>`,
      body.email_length && `<span class="em-pill p-slate">${esc(body.email_length)}</span>`,
      body.language && `<span class="em-pill p-slate">${icon("globe", 10)} ${esc(body.language)}</span>`,
    ].filter(Boolean).join("");

    const header = `
      <div class="em-hero">
        <div class="em-hero-who">${avatar(lead.email_receiver || "?", "md")}
          <div><small>To</small><b>${esc(lead.email_receiver || "Recipient")}</b>
            <span class="muted">${esc([lead.designation, lead.company].filter(Boolean).join(", "))}</span></div>
        </div>
        <div class="em-hero-chips">${chips}</div>
        <div class="em-hero-score s-${scoreTone(score)}" title="${esc(approved ? "The AI reviewer approved this email" : "Best draft after the review rounds; see the reviewer's note")}">
          ${scoreDial(score)}
          <div><b>${approved ? `${icon("check", 12)} Approved` : `${icon("alert", 12)} Needs a look`}</b>
            <small>AI reviewer · ${attempts} round${attempts === 1 ? "" : "s"}</small></div>
        </div>
      </div>`;

    const reviewer = fb ? `
      <div class="em-side-card em-review ${approved ? "ok" : "warn"}">
        <h5>${icon("checksq", 13)} Reviewer's note</h5>
        ${fb.issues.length ? `<small class="em-side-sub">Issues</small>${ulist(fb.issues)}` : ""}
        ${fb.fix ? `<small class="em-side-sub">How to fix</small><p>${esc(fb.fix)}</p>` : ""}
        <button type="button" class="btn btn-outline btn-sm btn-block" data-rewrite>${icon("refresh", 12)} Rewrite with this feedback</button>
      </div>` : `
      <div class="em-side-card em-review ok"><h5>${icon("checksq", 13)} Reviewer's note</h5>
        <p class="small">Approved on ${attempts === 1 ? "the first review" : `review ${attempts}`} with ${esc(score)}/10. No changes requested.</p></div>`;

    const emailTab = `
      <div class="em-res">
        <div class="em-compose">
          <div class="em-win"><span class="em-dots"><i></i><i></i><i></i></span><span>Draft email</span>
            <span class="em-edited hidden" data-edited>${icon("note", 11)} Edited · <button type="button" data-reset>Undo all edits</button></span></div>
          <div class="em-line"><label>To</label><span class="em-rcpt">${avatar(lead.email_receiver || "?", "xs")} <b>${esc(lead.email_receiver || "")}</b>${lead.contact_email ? ` <span class="muted">&lt;${esc(lead.contact_email)}&gt;</span>` : ""}</span>
            ${lead.contact_email ? `<button type="button" class="icon-btn xs" data-copy-to title="Copy address" aria-label="Copy address">${icon("copy", 11)}</button>` : ""}</div>
          <div class="em-line"><label>From</label><span class="muted">${esc(sender.name || "")}${sender.email ? ` &lt;${esc(sender.email)}&gt;` : ""}</span></div>
          <div class="em-line em-subj"><label for="emSubject">Subject</label><input id="emSubject" data-subject value="${esc(aiSubject)}" spellcheck="true" aria-label="Subject">
            <button type="button" class="icon-btn xs" data-copy-subject title="Copy subject" aria-label="Copy subject">${icon("copy", 11)}</button></div>
          <div class="em-ph hidden" data-ph></div>
          <textarea class="em-body" data-body spellcheck="true" aria-label="Email body" ${/bangla|bengali/i.test(body.language || "") ? 'lang="bn"' : ""}>${esc(aiBody)}</textarea>
          <div class="em-bar">
            <button type="button" class="btn btn-primary btn-sm" data-copy-body>${icon("copy", 12)} Copy email</button>
            <div class="em-open">
              <button type="button" class="btn btn-outline btn-sm" data-open-menu aria-haspopup="true" aria-expanded="false">${icon("arrow", 12)} Open in… ${icon("down", 11)}</button>
              <div class="em-menu hidden" role="menu" data-menu>
                <button type="button" role="menuitem" data-open="gmail"><span class="em-mi g">G</span><span><b>Gmail</b><small>Opens a new compose window</small></span></button>
                <button type="button" role="menuitem" data-open="outlook"><span class="em-mi o">O</span><span><b>Outlook on the web</b><small>Outlook / Microsoft 365</small></span></button>
                <button type="button" role="menuitem" data-open="mailto"><span class="em-mi m">${icon("mail", 12)}</span><span><b>Default mail app</b><small>Uses your computer's mail app</small></span></button>
                <button type="button" role="menuitem" data-open="eml"><span class="em-mi e">${icon("download", 12)}</span><span><b>Download .eml draft</b><small>Opens as a draft in Outlook / Thunderbird</small></span></button>
              </div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-copy-all title="Copy subject and body together">${icon("copy", 12)} Copy with subject</button>
            <span class="em-wc" data-wc></span>
          </div>
        </div>
        <aside class="em-side">
          ${reviewer}
          ${points.length ? `<div class="em-side-card"><h5>${icon(isCustom ? "layers" : "checksq", 13)} ${isCustom ? "CRM facts used" : "Points covered"}</h5>
            <ul class="em-checks">${points.map((p) => `<li>${icon("check", 11)}<span>${esc(p)}</span></li>`).join("")}</ul></div>` : ""}
          ${isCustom && arr(la.things_to_avoid).length ? `<div class="em-side-card"><h5>${icon("shield", 13)} Deliberately left out</h5>
            <ul class="em-checks no">${arr(la.things_to_avoid).map((p) => `<li>${icon("x", 11)}<span>${esc(p)}</span></li>`).join("")}</ul></div>` : ""}
          <button type="button" class="btn btn-ghost btn-sm btn-block" data-regen>${icon("sparkles", 12)} Write another version</button>
        </aside>
      </div>`;

    const tabs = [{ id: "email", label: "Email", icon: "mail", html: emailTab }];
    if (hasInsights) tabs.push({ id: "insights", label: "Lead insights", icon: "bulb", html: insightsTab(d) });
    tabs.push({ id: "pipeline", label: "AI pipeline", icon: "layers", html: pipelineTab(d) });

    return {
      title: aiSubject || "Email draft",
      header,
      tabs,
      onMount(root) {
        const subj = root.querySelector("[data-subject]"), ta = root.querySelector("[data-body]");
        const ph = root.querySelector("[data-ph]"), wc = root.querySelector("[data-wc]"), edited = root.querySelector("[data-edited]");
        const menu = root.querySelector("[data-menu]"), menuBtn = root.querySelector("[data-open-menu]");

        // restore this browser's edits of a saved email
        try {
          const saved = storeKey && JSON.parse(localStorage.getItem(storeKey) || "null");
          if (saved && typeof saved.body === "string") { ta.value = saved.body; subj.value = saved.subject ?? aiSubject; }
        } catch { /* storage unavailable */ }

        const grow = () => { ta.style.height = "auto"; ta.style.height = `${Math.max(260, ta.scrollHeight + 2)}px`; };
        const refresh = () => {
          const words = (ta.value.match(/\S+/g) || []).length;
          wc.textContent = `${words} words · ~${Math.max(1, Math.round(words / 200))} min read`;
          const isEdited = ta.value !== aiBody || subj.value !== aiSubject;
          edited.classList.toggle("hidden", !isEdited);
          const found = [...new Set([...ta.value.matchAll(PH_RE)].map((m) => m[0]))];
          ph.classList.toggle("hidden", !found.length);
          ph.innerHTML = found.length ? `${icon("alert", 13)}<span>Fill in ${found.length === 1 ? "this placeholder" : `these ${found.length} placeholders`} before sending:</span>
            ${found.map((p) => `<button type="button" data-ph-go="${esc(p)}">${esc(p)}</button>`).join("")}` : "";
          try {
            if (storeKey) isEdited ? localStorage.setItem(storeKey, JSON.stringify({ subject: subj.value, body: ta.value })) : localStorage.removeItem(storeKey);
          } catch { /* storage unavailable */ }
        };
        ta.addEventListener("input", () => { grow(); refresh(); });
        subj.addEventListener("input", refresh);
        // the tab may mount hidden: size the textarea once it's visible
        let lastW = 0;
        new ResizeObserver(([e]) => {
          const w = Math.round(e.contentRect.width);
          if (w && w !== lastW) { lastW = w; grow(); }
        }).observe(ta);
        grow(); refresh();

        ph.addEventListener("click", (e) => {
          const b = e.target.closest("[data-ph-go]");
          if (!b) return;
          const i = ta.value.indexOf(b.dataset.phGo);
          if (i < 0) return;
          ta.focus();
          ta.setSelectionRange(i, i + b.dataset.phGo.length);
        });
        root.querySelector("[data-reset]").addEventListener("click", () => {
          ta.value = aiBody; subj.value = aiSubject; grow(); refresh();
          UI.toast("Back to the AI's version");
        });

        const to = () => lead.contact_email || "";
        root.querySelector("[data-copy-body]").addEventListener("click", () => UI.copy(ta.value));
        root.querySelector("[data-copy-subject]").addEventListener("click", () => UI.copy(subj.value));
        root.querySelector("[data-copy-all]").addEventListener("click", () => UI.copy(`Subject: ${subj.value}\n\n${ta.value}`));
        root.querySelector("[data-copy-to]")?.addEventListener("click", () => UI.copy(toLine));

        const setMenu = (open) => { menu.classList.toggle("hidden", !open); menuBtn.setAttribute("aria-expanded", open); };
        menuBtn.addEventListener("click", (e) => { e.stopPropagation(); setMenu(menu.classList.contains("hidden")); });
        document.addEventListener("click", (e) => { if (!e.target.closest(".em-open")) setMenu(false); });
        menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { setMenu(false); menuBtn.focus(); } });
        menu.addEventListener("click", (e) => {
          const b = e.target.closest("[data-open]");
          if (!b) return;
          setMenu(false);
          if (PH_RE.test(ta.value)) UI.toast("Heads up: the email still has placeholders in [brackets]", "error");
          PH_RE.lastIndex = 0;
          const kind = b.dataset.open;
          if (kind === "eml") {
            const name = `${(subj.value || "email").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "email"}.eml`;
            return UI.download(name, emlFile({ name: lead.email_receiver || "", email: to() }, subj.value, ta.value), "message/rfc822");
          }
          const url = composeUrl[kind](to(), subj.value, ta.value);
          if (kind === "mailto") {
            if (url.length > 1900) UI.toast("Long email: some mail apps cut it off. Copy it if the body looks short.", "error");
            location.href = url;
          } else window.open(url, "_blank", "noopener");
        });

        root.querySelector("[data-regen]")?.addEventListener("click", () => window.EmailAgent?.regenerate());
        root.querySelector("[data-rewrite]")?.addEventListener("click", () => window.EmailAgent?.rewrite(fb?.fix || fb?.raw || ""));
      },
    };
  };
})();

/* AI Email Agent: input panel (type, recipient, brief, style, points, sender) and the
 * "agent at work" loading board shown while /api/features/email-agent/run is running. */
(function () {
  "use strict";
  const SLUG = "email-agent";
  const { esc, icon } = window.UI;
  const K = window.EmailKit;
  const $ = (id) => document.getElementById(id);

  const TONES = ["Professional", "Friendly", "Formal", "Warm", "Persuasive", "Apologetic", "Polite but firm"];
  const LANGS = ["English", "Bangla", "Hindi", "Urdu", "Arabic", "Spanish", "French", "German", "Chinese", "Japanese"];
  const SENDER_KEY = "email-agent:sender";
  const SENDER_FIELDS = ["name", "title", "company", "email", "phone", "website"];

  let api = null, el = {}, data = { leads: [], general_presets: [], custom_prompts: {}, sender: {} };
  const st = {
    type: "general", lead: null,                 // demo lead id | "manual" (general) | "own" (customized)
    tone: "Professional", length: "medium", lang: "English", tags: [], own: null, ownErr: "",
  };
  let job = null;
  const live = () => el.root?.dataset.live === "true";
  const leadById = (id) => data.leads.find((l) => l.id === id) || null;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* unavailable */ } },
  };

  // ---------------------------------------------------------------- current values
  function sender() {
    const s = {};
    el.root.querySelectorAll("[data-sender]").forEach((i) => { const v = i.value.trim(); if (v) s[i.dataset.sender] = v; });
    return s;
  }

  function recipient() {
    if (st.lead === "manual") {
      return { email_receiver: el.toName.value.trim(), contact_email: el.toEmail.value.trim(), company: el.toCompany.value.trim(), designation: el.toTitle.value.trim() };
    }
    if (st.lead === "own") return st.own?.lead_infos || null;
    return leadById(st.lead)?.lead_infos || null;
  }

  // CRM data sent with a customized email
  function crmData() {
    const src = st.lead === "own" ? st.own : leadById(st.lead);
    if (!src) return null;
    const out = { lead_details: src.lead_details || {} };
    K.CRM.forEach((c) => { out[c.key] = Array.isArray(src[c.key]) ? src[c.key] : []; });
    return out;
  }

  function body() {
    const to = recipient() || {};
    const b = {
      email_type: st.type,
      email_prompt: el.prompt.value.trim(),
      language: st.lang,
      email_tone: st.tone.toLowerCase(),
      email_length: st.length,
      lead_infos: Object.fromEntries(Object.entries(to).filter(([, v]) => String(v || "").trim())),
      sender_info: sender(),
      additional_infos: [...st.tags],
    };
    return st.type === "customized" ? { ...b, ...crmData() } : b;
  }

  // the saved demo response that matches this exact preset (demo mode / history search)
  function presetId() {
    const prompt = el.prompt.value.trim();
    if (st.type === "general") return data.general_presets.find((p) => p.lead === st.lead && p.email_prompt === prompt)?.id || "";
    const i = (data.custom_prompts[st.lead] || []).findIndex((p) => p.email_prompt === prompt);
    return i >= 0 ? `c-${st.lead}-${i}` : "";
  }

  function blocker() {
    if (st.type === "customized" && st.lead === "own") {
      if (!st.own) return st.ownErr ? "Fix the lead JSON" : "Paste the lead's CRM data";
      if (!live()) return "Needs the live API";
    }
    const to = recipient();
    if (!st.lead) return "Pick a recipient";
    if (!to?.email_receiver) return "Add the recipient's name";
    if (!el.prompt.value.trim()) return "Describe the email first";
    if (!sender().name) return "Add your name (From)";
    return "";
  }

  function updateRun() {
    const why = blocker();
    el.run.disabled = !!job || !!why;
    el.runLabel.textContent = job ? "Writing…" : why || (st.type === "customized" ? "Write customized email" : "Write email");
  }

  // ---------------------------------------------------------------- render
  function renderLeads() {
    const custom = st.type === "customized";
    const extra = custom
      ? `<button type="button" class="em-lead em-lead-add ${st.lead === "own" ? "active" : ""}" role="radio" aria-checked="${st.lead === "own"}" data-lead="own">
           <span class="em-av sm em-av-ic">${icon("code", 13)}</span><span class="em-lead-main"><b>Use your own lead data</b><small>Paste CRM JSON</small></span></button>`
      : `<button type="button" class="em-lead em-lead-add ${st.lead === "manual" ? "active" : ""}" role="radio" aria-checked="${st.lead === "manual"}" data-lead="manual">
           <span class="em-av sm em-av-ic">${icon("plus", 13)}</span><span class="em-lead-main"><b>Someone else</b><small>Type name and email</small></span></button>`;
    el.leads.innerHTML = data.leads.map((l, i) => {
      const li = l.lead_infos || {}, d = l.lead_details || {};
      const on = st.lead === l.id;
      return `<button type="button" class="em-lead a-${esc(l._accent || "blue")} ${on ? "active" : ""}" role="radio" aria-checked="${on}" data-lead="${esc(l.id)}" style="--i:${i}">
        ${K.avatar(li.email_receiver, "sm")}
        <span class="em-lead-main"><b>${esc(li.email_receiver)}</b><small>${esc([li.designation, li.company].filter(Boolean).join(" · "))}</small></span>
        ${custom ? `<span class="em-lead-n" title="CRM records the AI will read">${K.crmCount(l)}<small>records</small></span>`
                 : `<span class="em-pill p-${K.statusTone(d.lead_status)}">${esc(d.lead_status || "")}</span>`}
      </button>`;
    }).join("") + extra;
    el.toHint.textContent = custom ? "The AI reads this lead's full CRM history" : "Only name, company, email and title are used";
  }

  function renderCrm() {
    el.manual.classList.toggle("hidden", st.lead !== "manual");
    el.own.classList.toggle("hidden", st.lead !== "own");
    const lead = leadById(st.lead);
    if (!lead && !(st.lead === "own" && st.own)) { el.crm.classList.add("hidden"); return; }
    const src = lead || st.own;
    const li = src.lead_infos || {}, d = src.lead_details || {};
    const custom = st.type === "customized";
    const facts = [d.stage, d.deal_value, d.industry].filter(Boolean);
    el.crm.classList.remove("hidden");
    el.crm.innerHTML = `
      <div class="em-crm-card ${custom ? "on" : ""}">
        <div class="em-crm-who">${K.avatar(li.email_receiver, "md")}
          <div><b>${esc(li.email_receiver || "")}</b><small>${esc(li.contact_email || "no email address")}</small></div>
          ${lead?._headline ? `<span class="em-crm-head">${esc(lead._headline)}</span>` : ""}
        </div>
        ${custom ? `
          ${facts.length ? `<div class="em-crm-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</div>` : ""}
          <div class="em-crm-read"><small>${icon("eye", 11)} The AI will read</small>
            <div class="em-crm-types">${K.CRM.map((c) => {
              const n = Array.isArray(src[c.key]) ? src[c.key].length : 0;
              return `<button type="button" class="em-ctype t-${c.tone} ${n ? "" : "zero"}" data-history title="View ${c.label.toLowerCase()}">${icon(c.ic, 11)}<b>${n}</b> ${n === 1 ? c.one : c.label.toLowerCase()}</button>`;
            }).join("")}</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm btn-block" data-history>${icon("history", 12)} View CRM history</button>`
        : `<p class="em-crm-note">${icon("info", 11)} General emails don't use the CRM history. Switch to <button type="button" class="link-btn" data-switch>Customized</button> to tailor it to ${esc(K.firstName(li.email_receiver))}'s history.</p>`}
      </div>`;
  }

  function renderIdeas() {
    let ideas;
    if (st.type === "general") {
      ideas = data.general_presets.map((p) => ({ key: p.id, ic: p.icon || "mail", title: p.title, sub: K.firstName(leadById(p.lead)?.lead_infos?.email_receiver) }));
    } else {
      const ps = data.custom_prompts[st.lead] || [];
      ideas = ps.map((p, i) => ({ key: `c-${st.lead}-${i}`, ic: "sparkles", title: p.title }));
    }
    const cur = presetId();
    el.ideas.innerHTML = ideas.length
      ? `<small class="muted">${st.type === "general" ? "Try a sample:" : "Ideas for this lead:"}</small>${ideas.map((x) =>
        `<button type="button" class="em-idea ${x.key === cur ? "active" : ""}" data-idea="${esc(x.key)}">${icon(x.ic, 11)}<span>${esc(x.title)}</span>${x.sub ? `<em>${esc(x.sub)}</em>` : ""}</button>`).join("")}`
      : "";
  }

  function renderTones() {
    const list = TONES.some((t) => t.toLowerCase() === st.tone.toLowerCase()) ? TONES : [...TONES, st.tone];
    el.tones.innerHTML = list.map((t) => {
      const on = t.toLowerCase() === st.tone.toLowerCase();
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? "active" : ""}" data-tone="${esc(t)}">${esc(t)}</button>`;
    }).join("") + `<input type="text" class="em-tone-own" data-tone-own placeholder="Other…" maxlength="60" aria-label="Custom tone">`;
  }

  function renderLength() {
    el.length.querySelectorAll("[data-len]").forEach((b) => { const on = b.dataset.len === st.length; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
  }

  function renderLang() {
    const list = LANGS.includes(st.lang) ? LANGS : [...LANGS, st.lang];
    el.lang.innerHTML = list.map((l) => `<option ${l === st.lang ? "selected" : ""}>${esc(l)}</option>`).join("");
  }

  function renderTags() {
    el.tagsBox.querySelectorAll(".em-tag").forEach((t) => t.remove());
    el.tagInput.insertAdjacentHTML("beforebegin", st.tags.map((t, i) =>
      `<span class="em-tag"><span>${esc(t)}</span><button type="button" data-untag="${i}" aria-label="Remove">${icon("x", 10)}</button></span>`).join(""));
  }

  function renderSender() {
    const s = sender();
    el.fromAv.innerHTML = K.avatar(s.name || "?", "sm");
    el.fromSummary.textContent = s.name ? [s.name, [s.title, s.company].filter(Boolean).join(", ")].filter(Boolean).join(" · ") : "Add your name";
    el.fromToggle.classList.toggle("bad", !s.name);
  }

  function renderAll() {
    el.root.querySelectorAll("[data-type]").forEach((b) => { const on = b.dataset.type === st.type; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
    el.root.classList.toggle("is-custom", st.type === "customized");
    renderLeads(); renderCrm(); renderIdeas(); renderTones(); renderLength(); renderLang(); renderTags(); renderSender();
    updateRun();
  }

  // ---------------------------------------------------------------- actions
  function setType(type) {
    if (st.type === type) return;
    st.type = type;
    if (type === "customized" && (st.lead === "manual" || !st.lead)) st.lead = data.leads[0]?.id || null;
    if (type === "general" && st.lead === "own") st.lead = data.leads[0]?.id || null;
    renderAll();
  }

  function setLead(id) {
    st.lead = id;
    renderLeads(); renderCrm(); renderIdeas(); updateRun();
    if (id === "manual") el.toName.focus();
    if (id === "own") el.ownJson.focus();
  }

  function applyIdea(key) {
    if (st.type === "general") {
      const p = data.general_presets.find((x) => x.id === key);
      if (!p) return;
      st.lead = p.lead;
      fill(p);
    } else {
      const m = key.match(/^c-(.+)-(\d+)$/);
      const p = m && (data.custom_prompts[m[1]] || [])[Number(m[2])];
      if (!p) return;
      fill(p);
    }
    renderAll();
    el.prompt.classList.remove("em-flash"); void el.prompt.offsetWidth; el.prompt.classList.add("em-flash");
  }

  function fill(p) {
    el.prompt.value = p.email_prompt || "";
    st.tone = cap(p.email_tone || "professional");
    st.length = p.email_length || "medium";
    st.lang = p.language || "English";
    st.tags = [...(p.additional_infos || [])];
    countPrompt();
  }

  const cap = (s) => String(s).replace(/^\w/, (c) => c.toUpperCase());
  const countPrompt = () => { el.promptCount.textContent = `${el.prompt.value.length}/4000`; };

  function addTag(text) {
    const t = String(text || "").trim().slice(0, 500);
    if (!t || st.tags.includes(t) || st.tags.length >= 20) return;
    st.tags.push(t);
    renderTags();
  }

  function checkOwn(text) {
    st.own = null; st.ownErr = "";
    if (!text.trim()) return;
    let d;
    try { d = JSON.parse(text); } catch (e) { st.ownErr = `Not valid JSON: ${e.message}`; return; }
    if (!d || typeof d !== "object" || Array.isArray(d)) { st.ownErr = "The JSON must be an object."; return; }
    if (!String(d.lead_infos?.email_receiver || "").trim()) { st.ownErr = "Missing lead_infos.email_receiver (the lead's name)."; return; }
    const bad = K.CRM.find((c) => d[c.key] != null && !Array.isArray(d[c.key]));
    if (bad) { st.ownErr = `"${bad.key}" must be a list.`; return; }
    st.own = d;
  }

  function onOwn() {
    checkOwn(el.ownJson.value);
    el.ownStat.className = st.own ? "ok" : st.ownErr ? "bad" : "muted";
    el.ownStat.textContent = st.own
      ? `✓ ${st.own.lead_infos.email_receiver} · ${K.crmCount(st.own)} CRM records`
      : st.ownErr || "Paste a lead's CRM data as JSON.";
    renderCrm(); updateRun();
  }

  function openHistory() {
    const src = st.lead === "own" ? st.own : leadById(st.lead);
    if (!src) return;
    const li = src.lead_infos || {};
    K.drawer.open(
      `${K.avatar(li.email_receiver, "md")}<div><b>${esc(li.email_receiver || "")}</b><small>${esc([li.designation, li.company].filter(Boolean).join(" · "))} · ${K.crmCount(src)} CRM records</small></div>`,
      K.crmHistory(src));
  }

  // ---------------------------------------------------------------- run
  async function run(extraNote) {
    if (job) return;
    const why = blocker();
    if (why) return UI.toast(why, "error");
    const b = body();
    if (extraNote) b.additional_infos = [...b.additional_infos, extraNote].slice(-20);
    job = { started: performance.now() };
    updateRun();
    api.setRunParam(null);
    board.mount(b);
    if (window.innerWidth < 1100) $("resultPanel").scrollIntoView({ behavior: "smooth", block: "start" });

    const fd = new FormData();
    fd.append("params", JSON.stringify({ lead: st.lead === "manual" || st.lead === "own" ? "custom" : st.lead, preset: presetId(), body: b }));
    try {
      const res = await fetch(`/api/features/${SLUG}/run`, { method: "POST", body: fd });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.detail || `Request failed (${res.status})`);
      await board.complete(payload.data || {});
      api.renderResult(payload);
      const d = payload.data || {};
      UI.toast(d.evaluation === "approved" ? `Email ready: approved by the AI reviewer (${d.evaluation_score}/10)` : `Email ready: best draft after ${d.evaluation_attempts || 1} review rounds`, "success");
      if (payload.run_id) { api.setRunParam(payload.run_id); api.loadHistory(); }
      else if (payload.history_error) UI.toast(`Result not saved: ${payload.history_error}`, "error");
    } catch (err) {
      board.stop();
      api.els.body.innerHTML = `<div class="alert-error"><b>Could not write the email.</b> ${esc(err.message)}</div>`;
      api.setView("body");
      UI.toast(err.message, "error");
    } finally {
      job = null;
      updateRun();
    }
  }

  // ---------------------------------------------------------------- loading board
  const board = {
    t: null, clock: null, root: null, s: null,
    mount(b) {
      const custom = b.email_type === "customized";
      const name = b.lead_infos.email_receiver || "your lead";
      const recs = custom ? K.CRM.flatMap((c) => (b[c.key] || []).map((r) => ({ c, r }))) : [];
      const steps = [
        { k: "read", ic: custom ? "history" : "note", t: custom ? "Reading the CRM history" : "Reading your brief",
          sub: custom ? `${recs.length} records: emails, calls, messages, tasks, notes` : `${b.email_tone} · ${b.email_length} · ${b.language}` },
        custom && { k: "analyze", ic: "search", t: "Analyzing the lead", sub: "Sentiment, needs, promises, what to keep internal" },
        { k: "draft", ic: "note", t: "Drafting the email", sub: "Subject, greeting, body, call to action, signature" },
        { k: "review", ic: "checksq", t: "AI reviewer checking", sub: "Scores the draft and sends it back if it falls short" },
      ].filter(Boolean);
      this.s = { custom, steps, recs, phase: 0, round: 1, responded: false, resolve: null, lines: 0 };
      api.els.body.innerHTML = `
        <div class="em-boot ${custom ? "custom" : ""}">
          <div class="em-boot-head">
            <div class="em-env" aria-hidden="true"><span class="em-env-paper"></span><span class="em-env-body">${icon("mail", 22)}</span></div>
            <div class="em-boot-title"><strong>Writing to ${esc(K.firstName(name))}…</strong><small data-sub>${custom ? "Customized email from the CRM history" : "General email from your brief"}</small></div>
            <span class="em-boot-time" data-time>0:00</span>
          </div>
          <div class="em-boot-grid">
            <ol class="em-bsteps">${steps.map((s) => `
              <li data-step="${s.k}"><span class="em-bs-ic">${icon(s.ic, 13)}</span><div><b>${s.t}</b><small data-s-sub>${esc(s.sub)}</small>
                ${s.k === "read" && custom ? `<div class="em-bchips">${recs.map((x, i) => `<span class="t-${x.c.tone}" data-rec="${i}">${icon(x.c.ic, 10)}</span>`).join("")}</div>` : ""}
              </div><span class="em-bs-state"></span></li>`).join("")}
            </ol>
            <div class="em-paper" aria-hidden="true">
              <div class="em-paper-to">${K.avatar(name, "xs")}<span>${esc(name)}</span></div>
              <i class="subj"></i>
              ${[92, 100, 86, 0, 97, 74, 0, 58, 40].map((w, i) => w ? `<i style="--w:${w}%" data-line="${i}"></i>` : `<b data-line="${i}"></b>`).join("")}
              <span class="em-stamp" data-stamp>${icon("check", 14)}<span data-stamp-t>Approved</span></span>
            </div>
          </div>
          <div class="em-boot-tick" data-tick>${icon("sparkles", 12)} <span>Connecting to the email agent…</span></div>
          ${live() ? `<p class="muted small em-boot-note">${custom ? "Customized emails take 20–60 seconds: the agent reads the history, drafts, and may rewrite after review." : "Usually ready in 10–20 seconds."}</p>` : ""}
        </div>`;
      api.setView("body");
      this.root = api.els.body.querySelector(".em-boot");
      clearInterval(this.clock);
      this.clock = setInterval(() => {
        const t = this.root?.querySelector("[data-time]");
        if (t && job) t.textContent = UI.fmtTime((performance.now() - job.started) / 1000);
      }, 500);
      clearTimeout(this.t);
      this.enter(0);
    },
    q(sel) { return this.root?.querySelector(sel); },
    tick(text) {
      const t = this.q("[data-tick] span");
      if (!t) return;
      t.classList.remove("in"); void t.offsetWidth;
      t.textContent = text; t.classList.add("in");
    },
    mark(k, cls) {
      const li = this.q(`[data-step="${k}"]`);
      if (!li) return;
      li.classList.remove("busy", "done", "again");
      if (cls) li.classList.add(cls);
    },
    paper(n) {         // reveal n lines of the "draft" on paper
      this.root?.querySelectorAll("[data-line]").forEach((l) => l.classList.toggle("on", Number(l.dataset.line) < n));
      this.q(".em-paper i.subj")?.classList.toggle("on", n > 0);
    },
    enter(i) {
      const s = this.s;
      if (!this.root?.isConnected) return;
      s.phase = i;
      const step = s.steps[i];
      const fast = s.responded;
      if (!step) return this.finish();
      s.steps.slice(0, i).forEach((x) => this.mark(x.k, "done"));
      this.mark(step.k, "busy");
      if (step.k === "read") {
        this.tick(s.custom ? "Reading every email, call, message and note…" : "Reading your brief…");
        if (s.custom) {
          s.recs.forEach((x, j) => setTimeout(() => this.q(`[data-rec="${j}"]`)?.classList.add("on"), fast ? 0 : j * 200));
          return this.next(i, fast ? 200 : Math.max(1600, s.recs.length * 200 + 400));
        }
        return this.next(i, fast ? 200 : 1300);
      }
      if (step.k === "analyze") {
        const lines = ["Looking for what the lead asked for…", "Finding promises made on calls…", "Separating internal notes…", "Choosing the best angle…"];
        lines.forEach((l, j) => setTimeout(() => s.phase === i && !s.responded && this.tick(l), j * 2300));
        return this.next(i, fast ? 220 : 9500);
      }
      if (step.k === "draft") {
        this.q(".em-paper")?.classList.remove("redo");
        this.tick(s.round > 1 ? `Rewriting with the reviewer's feedback (round ${s.round})…` : "Writing the subject and body…");
        this.q(`[data-step="draft"] [data-s-sub]`).textContent = s.round > 1 ? `Round ${s.round}: applying the reviewer's feedback` : step.sub;
        this.paper(0);
        const total = 9, per = fast ? 25 : 650;
        for (let n = 1; n <= total; n++) setTimeout(() => s.phase === i && this.paper(n), n * per);
        return this.next(i, fast ? 260 : 6500);
      }
      if (step.k === "review") {
        this.tick("The AI reviewer is scoring the draft…");
        return this.next(i, fast ? 220 : 6000);
      }
    },
    next(i, ms) {
      clearTimeout(this.t);
      this.t = setTimeout(() => {
        const s = this.s;
        const last = i === s.steps.length - 1;
        if (!last) return this.enter(i + 1);
        if (s.responded) return this.finish();
        // still waiting: the reviewer sent it back, draft again (the API allows up to 3 rounds)
        if (s.round < 3) {
          s.round++;
          this.mark("review", "again");
          this.q(`[data-step="review"] [data-s-sub]`).textContent = `Asked for changes · round ${s.round} coming`;
          this.q(".em-paper")?.classList.add("redo");
          return this.enter(s.steps.findIndex((x) => x.k === "draft"));
        }
        this.tick("Picking the best draft…");
      }, ms);
    },
    finish() {
      const s = this.s, d = s.result || {};
      clearTimeout(this.t);
      s.steps.forEach((x) => this.mark(x.k, "done"));
      this.paper(9);
      const ok = String(d.evaluation || "").toLowerCase() === "approved";
      const stamp = this.q("[data-stamp]");
      if (stamp) {
        stamp.classList.add("on", ok ? "ok" : "warn");
        this.q("[data-stamp-t]").textContent = d.evaluation_score != null ? `${d.evaluation_score}/10` : "Ready";
      }
      this.q(`[data-step="review"] [data-s-sub]`).textContent = d.evaluation_score != null
        ? `${ok ? "Approved" : "Best draft kept"} · ${d.evaluation_score}/10 after ${d.evaluation_attempts || 1} round${d.evaluation_attempts === 1 ? "" : "s"}` : "Done";
      this.tick("Email ready");
      clearInterval(this.clock);
      this.root?.classList.add("ready");
      setTimeout(() => s.resolve?.(), 750);
    },
    // response arrived: fast-forward the remaining steps, resolve when done
    complete(result) {
      if (!this.root?.isConnected || !this.s) return Promise.resolve();
      return new Promise((resolve) => {
        this.s.resolve = resolve;
        this.s.responded = true;
        this.s.result = result;
        this.enter(Math.min(this.s.phase + (this.q(`[data-step="${this.s.steps[this.s.phase]?.k}"]`)?.classList.contains("busy") ? 1 : 0), this.s.steps.length));
        setTimeout(resolve, 5000);                  // never block the result
      });
    },
    stop() { clearTimeout(this.t); clearInterval(this.clock); },
  };

  // ---------------------------------------------------------------- controller
  window.EmailAgent = {
    regenerate: () => run(),
    rewrite(feedback) {
      const note = `Reviewer feedback on the previous draft, apply it: ${String(feedback || "").replace(/\s+/g, " ").trim()}`.slice(0, 500);
      UI.toast("Rewriting with the reviewer's feedback");
      run(note);
    },
  };

  window.InputControllers = window.InputControllers || {};
  window.InputControllers[SLUG] = {
    async init(a) {
      api = a;
      el = {
        root: $("emIn"), leads: $("emLeads"), toHint: $("emToHint"), manual: $("emManual"), own: $("emOwn"), crm: $("emCrm"),
        ownJson: $("emOwnJson"), ownStat: $("emOwnStat"),
        toName: $("emToName"), toEmail: $("emToEmail"), toCompany: $("emToCompany"), toTitle: $("emToTitle"),
        prompt: $("emPrompt"), promptCount: $("emPromptCount"), ideas: $("emIdeas"),
        tones: $("emTones"), length: $("emLength"), lang: $("emLang"),
        tagsBox: $("emTags"), tagInput: $("emTagInput"),
        fromToggle: $("emFromToggle"), from: $("emFrom"), fromAv: $("emFromAv"), fromSummary: $("emFromSummary"),
        run: $("runBtn"), runLabel: $("emRunLabel"),
      };

      el.root.querySelectorAll("[data-type]").forEach((b) => b.addEventListener("click", () => !job && setType(b.dataset.type)));
      el.leads.addEventListener("click", (e) => { const b = e.target.closest("[data-lead]"); if (b && !job) setLead(b.dataset.lead); });
      el.leads.addEventListener("keydown", (e) => {
        if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
        const btns = [...el.leads.querySelectorAll("[data-lead]")];
        const i = Math.max(0, btns.findIndex((b) => b.dataset.lead === st.lead));
        const n = btns[(i + (e.key === "ArrowDown" ? 1 : btns.length - 1)) % btns.length];
        e.preventDefault(); setLead(n.dataset.lead); el.leads.querySelector(`[data-lead="${n.dataset.lead}"]`)?.focus();
      });
      el.crm.addEventListener("click", (e) => {
        if (e.target.closest("[data-history]")) openHistory();
        if (e.target.closest("[data-switch]")) setType("customized");
      });
      [el.toName, el.toEmail, el.toCompany, el.toTitle].forEach((i) => i.addEventListener("input", updateRun));

      let t = null;
      el.ownJson.addEventListener("input", () => { clearTimeout(t); t = setTimeout(onOwn, 250); });
      $("emOwnTemplate").addEventListener("click", () => {
        const base = leadById(st.lead) || data.leads[0];
        if (!base) return;
        const { id, ...rest } = base;
        el.ownJson.value = JSON.stringify(Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith("_"))), null, 2);
        onOwn();
        UI.toast("Template loaded: edit it, then write the email");
      });

      el.prompt.addEventListener("input", () => { countPrompt(); renderIdeas(); updateRun(); });
      el.prompt.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
      el.ideas.addEventListener("click", (e) => { const b = e.target.closest("[data-idea]"); if (b && !job) applyIdea(b.dataset.idea); });

      el.tones.addEventListener("click", (e) => {
        const b = e.target.closest("[data-tone]");
        if (!b) return;
        st.tone = b.dataset.tone;
        renderTones();
      });
      el.tones.addEventListener("keydown", (e) => {
        const i = e.target.closest("[data-tone-own]");
        if (i && e.key === "Enter" && i.value.trim()) { e.preventDefault(); st.tone = cap(i.value.trim()); renderTones(); }
      });
      el.tones.addEventListener("focusout", (e) => {
        const i = e.target.closest("[data-tone-own]");
        if (i && i.value.trim()) { st.tone = cap(i.value.trim()); renderTones(); }
      });
      el.length.addEventListener("click", (e) => { const b = e.target.closest("[data-len]"); if (b) { st.length = b.dataset.len; renderLength(); } });
      el.lang.addEventListener("change", () => { st.lang = el.lang.value; });

      el.tagInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(el.tagInput.value); el.tagInput.value = ""; }
        else if (e.key === "Backspace" && !el.tagInput.value && st.tags.length) { st.tags.pop(); renderTags(); }
      });
      el.tagInput.addEventListener("blur", () => { if (el.tagInput.value.trim()) { addTag(el.tagInput.value); el.tagInput.value = ""; } });
      el.tagsBox.addEventListener("click", (e) => {
        const x = e.target.closest("[data-untag]");
        if (x) { st.tags.splice(Number(x.dataset.untag), 1); renderTags(); }
        else if (e.target === el.tagsBox) el.tagInput.focus();
      });

      el.fromToggle.addEventListener("click", () => {
        const open = el.from.classList.contains("hidden");
        el.from.classList.toggle("hidden", !open);
        el.fromToggle.setAttribute("aria-expanded", open);
      });
      el.root.querySelectorAll("[data-sender]").forEach((i) => i.addEventListener("input", () => {
        store.set(SENDER_KEY, sender());
        renderSender(); updateRun();
      }));

      updateRun();
      try {
        const res = await fetch("/api/email-agent/samples");
        const got = await res.json();
        if (!res.ok || !Array.isArray(got.leads)) throw new Error();
        data = got;
      } catch {
        el.leads.innerHTML = `<p class="muted small">Could not load the demo CRM.</p>`;
      }
      const saved = store.get(SENDER_KEY);
      const s = saved && saved.name ? saved : data.sender || {};
      el.root.querySelectorAll("[data-sender]").forEach((i) => { i.value = s[i.dataset.sender] || ""; });
      if (data.general_presets[0]) { st.lead = data.general_presets[0].lead; fill(data.general_presets[0]); }
      else st.lead = data.leads[0]?.id || "manual";
      countPrompt();
      renderAll();
    },
    run: () => run(),
    busy: () => !!job,
    restore(payload) {
      const b = payload.input?.body;
      if (!b || typeof b !== "object") return;
      st.type = b.email_type === "customized" ? "customized" : "general";
      const ref = payload.input?.lead;
      const li = b.lead_infos || {};
      if (ref && leadById(ref)) st.lead = ref;
      else if (st.type === "general") {
        st.lead = "manual";
        el.toName.value = li.email_receiver || ""; el.toEmail.value = li.contact_email || "";
        el.toCompany.value = li.company || ""; el.toTitle.value = li.designation || "";
      } else {
        st.lead = "own";
        const own = { lead_infos: li, lead_details: b.lead_details || {} };
        K.CRM.forEach((c) => { own[c.key] = b[c.key] || []; });
        el.ownJson.value = JSON.stringify(own, null, 2);
        checkOwn(el.ownJson.value);
        el.ownStat.className = st.own ? "ok" : "bad";
        el.ownStat.textContent = st.own ? `✓ ${li.email_receiver} · ${K.crmCount(st.own)} CRM records` : st.ownErr;
      }
      el.prompt.value = b.email_prompt || "";
      st.tone = cap(b.email_tone || "professional");
      st.length = b.email_length || "medium";
      st.lang = b.language || "English";
      st.tags = (b.additional_infos || []).filter((t) => !/^Reviewer feedback on the previous draft/.test(t));
      const s = b.sender_info || {};
      if (s.name) el.root.querySelectorAll("[data-sender]").forEach((i) => { i.value = s[i.dataset.sender] || ""; });
      countPrompt();
      renderAll();
    },
  };
})();

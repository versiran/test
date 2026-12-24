"use strict";

const config = window.APP_CONFIG || {};
const configured =
  config.SUPABASE_URL &&
  config.SUPABASE_ANON_KEY &&
  !config.SUPABASE_URL.includes("YOUR_") &&
  !config.SUPABASE_ANON_KEY.includes("YOUR_");

const $ = (id) => document.getElementById(id);
const IDENTITY_KEY = "buyReviewIdentity";

let supabase = null;
let identity = loadIdentity(); // { id, name, key }
let myGroups = []; // { id, name, code, creator_id, members: [{id, name}] }
let allCases = [];
let votesByCase = {};
let commentsByCase = {};
let nameById = {};

function loadIdentity() {
  try {
    return JSON.parse(localStorage.getItem(IDENTITY_KEY)) || null;
  } catch {
    return null;
  }
}

function saveIdentity() {
  if (identity) localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
  else localStorage.removeItem(IDENTITY_KEY);
}

function showMessage(text) {
  $("message").textContent = text || "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function randomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  for (const n of buf) code += chars[n % chars.length];
  return code;
}

async function init() {
  if (!configured) {
    $("setupNotice").hidden = false;
    return;
  }
  if (!window.supabase) { showMessage("連線元件載入失敗，請重新整理頁面。"); renderAuth(); return; }
  supabase = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);

  if (identity) {
    // 驗證這台裝置的帳號仍存在且密鑰相符
    const { data } = await supabase
      .from("profiles")
      .select("id, name")
      .eq("id", identity.id)
      .eq("device_key", identity.key)
      .maybeSingle();
    if (!data) identity = null;
    else identity.name = data.name;
    saveIdentity();
  }

  renderAuth();
  if (identity) await refreshAll();
}

function renderAuth() {
  $("authSection").hidden = Boolean(identity);
  $("appSection").hidden = !identity;
  $("accountBar").hidden = !identity;
  if (identity) $("accountName").textContent = identity.name;
}

async function refreshAll() {
  showMessage("");
  await loadGroups();
  await loadCases();
  renderGroups();
  renderCaseFormGroups();
  renderCases();
}

async function loadGroups() {
  const { data: memberships, error } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("profile_id", identity.id);
  if (error) throw error;

  const groupIds = memberships.map((m) => m.group_id);
  if (!groupIds.length) {
    myGroups = [];
    return;
  }

  const [{ data: groups, error: gErr }, { data: members, error: mErr }] = await Promise.all([
    supabase.from("groups").select("id, name, code, creator_id").in("id", groupIds),
    supabase.from("group_members").select("group_id, profile_id").in("group_id", groupIds),
  ]);
  if (gErr) throw gErr;
  if (mErr) throw mErr;

  const memberIds = [...new Set(members.map((m) => m.profile_id))];
  const { data: profiles, error: pErr } = await supabase
    .from("profiles")
    .select("id, name")
    .in("id", memberIds);
  if (pErr) throw pErr;
  for (const p of profiles) nameById[p.id] = p.name;

  myGroups = groups.map((g) => ({
    ...g,
    members: members
      .filter((m) => m.group_id === g.id)
      .map((m) => ({ id: m.profile_id, name: nameById[m.profile_id] || "（未知）" })),
  }));
}

async function loadCases() {
  const groupIds = myGroups.map((g) => g.id);
  if (!groupIds.length) {
    allCases = [];
    votesByCase = {};
    commentsByCase = {};
    return;
  }

  const { data: cases, error } = await supabase
    .from("cases")
    .select("*")
    .in("group_id", groupIds)
    .order("created_at", { ascending: false });
  if (error) throw error;
  allCases = cases;

  const caseIds = cases.map((c) => c.id);
  votesByCase = {};
  commentsByCase = {};
  if (!caseIds.length) return;

  const [{ data: votes, error: vErr }, { data: comments, error: cErr }] = await Promise.all([
    supabase.from("votes").select("case_id, profile_id, choice, reason").in("case_id", caseIds),
    supabase
      .from("comments")
      .select("id, case_id, profile_id, body, created_at")
      .in("case_id", caseIds)
      .order("created_at", { ascending: true }),
  ]);
  if (vErr) throw vErr;
  if (cErr) throw cErr;

  for (const v of votes) (votesByCase[v.case_id] ||= []).push(v);
  for (const c of comments) (commentsByCase[c.case_id] ||= []).push(c);

  const missingIds = [...new Set([...votes, ...comments, ...cases.map((c) => ({ profile_id: c.proposer_id }))]
    .map((r) => r.profile_id)
    .filter((id) => !nameById[id]))];
  if (missingIds.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", missingIds);
    for (const p of profiles || []) nameById[p.id] = p.name;
  }
}

function renderGroups() {
  const list = $("groupList");
  if (!myGroups.length) {
    list.innerHTML = '<p class="empty">你還沒有小組。建立一個，或用朋友給的代碼加入。</p>';
    return;
  }
  list.innerHTML = myGroups
    .map(
      (g) => `
      <div class="group-item">
        <div class="grow">
          <strong>${escapeHtml(g.name)}</strong>
          <div class="members">成員：${g.members.map((m) => escapeHtml(m.name)).join("、")}</div>
        </div>
        <span class="group-code">${escapeHtml(g.code)}</span>
        <button type="button" class="btn btn-ghost" data-action="copy-code" data-code="${escapeHtml(g.code)}">複製代碼</button>
        ${g.creator_id === identity.id
          ? `<button type="button" class="btn btn-ghost" data-action="reset-code" data-group="${g.id}">重設代碼</button>`
          : ""}
        <button type="button" class="btn btn-ghost" data-action="leave-group" data-group="${g.id}">退出</button>
      </div>`
    )
    .join("");
}

function renderCaseFormGroups() {
  const options = myGroups
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)}</option>`)
    .join("");
  $("caseGroupSelect").innerHTML = options || '<option value="">（先建立或加入小組）</option>';
  $("createCaseForm").querySelector("button[type=submit]").disabled = !myGroups.length;

  const current = $("groupFilter").value;
  $("groupFilter").innerHTML =
    '<option value="all">全部小組</option>' + options;
  if ([...$("groupFilter").options].some((o) => o.value === current)) {
    $("groupFilter").value = current;
  }
}

const OUTCOME_LABEL = { bought: "買了", not_bought: "不買了", shelved: "先擱置" };

function renderCases() {
  const groupFilter = $("groupFilter").value || "all";
  const statusFilter = $("statusFilter").value;
  const groupName = Object.fromEntries(myGroups.map((g) => [g.id, g.name]));

  const visible = allCases.filter(
    (c) =>
      (groupFilter === "all" || c.group_id === groupFilter) &&
      (statusFilter === "all" || c.status === statusFilter)
  );

  const list = $("caseList");
  if (!visible.length) {
    list.innerHTML = '<p class="empty">沒有符合條件的案件。</p>';
    return;
  }

  list.innerHTML = visible.map((c) => caseHtml(c, groupName[c.group_id])).join("");
}

function caseHtml(c, groupLabel) {
  const votes = votesByCase[c.id] || [];
  const buyVotes = votes.filter((v) => v.choice === "buy");
  const notBuyVotes = votes.filter((v) => v.choice === "not_buy");
  const total = votes.length;
  const buyPct = total ? (buyVotes.length / total) * 100 : 0;
  const myVote = votes.find((v) => v.profile_id === identity.id);
  const closed = c.status === "closed";
  const comments = commentsByCase[c.id] || [];

  const voterItem = (v) => `
    <li>
      <span class="${v.choice === "buy" ? "v-buy" : "v-notbuy"}">${v.choice === "buy" ? "買" : "不買"}</span>
      ${escapeHtml(nameById[v.profile_id] || "（未知）")}${v.reason ? "：" + escapeHtml(v.reason) : ""}
    </li>`;

  return `
  <article class="case-item" data-case="${c.id}">
    ${closed ? `<span class="stamp">${OUTCOME_LABEL[c.outcome] || "已結案"}</span>` : ""}
    <h3>${escapeHtml(c.name)}</h3>
    <div class="case-meta">
      ${escapeHtml(groupLabel || "")}・提案：${escapeHtml(nameById[c.proposer_id] || "（未知）")}
      ${c.price != null ? "・價格：" + escapeHtml(c.price) : ""}
      ${c.link ? `・<a href="${escapeHtml(c.link)}" target="_blank" rel="noopener noreferrer">商品連結</a>` : ""}
    </div>
    ${c.reason ? `<p class="case-reason">${escapeHtml(c.reason)}</p>` : ""}

    <div class="vote-bar">
      <div class="buy-part" style="width:${buyPct}%"></div>
      <div class="notbuy-part" style="width:${total ? 100 - buyPct : 0}%"></div>
    </div>
    <div class="vote-counts">買 ${buyVotes.length} 票・不買 ${notBuyVotes.length} 票</div>
    ${votes.length ? `<ul class="voter-list">${votes.map(voterItem).join("")}</ul>` : '<p class="muted">還沒有人投票。</p>'}

    ${closed ? "" : `
    <div class="vote-controls">
      <input type="text" maxlength="200" placeholder="理由（選填）" data-role="vote-reason"
             value="${escapeHtml(myVote?.reason || "")}">
      <button type="button" class="btn btn-buy ${myVote?.choice === "buy" ? "selected" : ""}"
              data-action="vote" data-choice="buy">買</button>
      <button type="button" class="btn btn-notbuy ${myVote?.choice === "not_buy" ? "selected" : ""}"
              data-action="vote" data-choice="not_buy">不買</button>
      ${myVote ? '<button type="button" class="btn btn-ghost" data-action="retract">收回這一票</button>' : ""}
    </div>`}

    <div class="comments">
      ${comments.map((cm) => `
        <p class="comment"><span class="who">${escapeHtml(nameById[cm.profile_id] || "（未知）")}</span>：${escapeHtml(cm.body)}
        ${cm.profile_id === identity.id
          ? `<button type="button" class="btn btn-ghost" data-action="delete-comment" data-comment="${cm.id}">刪除</button>`
          : ""}
        </p>`).join("")}
      <form class="comment-form" data-role="comment-form">
        <input type="text" maxlength="500" placeholder="留言勸敗或勸退…" required>
        <button type="submit" class="btn">留言</button>
      </form>
    </div>

    ${c.proposer_id === identity.id ? `
    <div class="close-controls">
      ${closed
        ? '<button type="button" class="btn btn-ghost" data-action="reopen">重新開啟審核</button>'
        : `
          <span class="muted">結案：</span>
          <button type="button" class="btn" data-action="close" data-outcome="bought">買了</button>
          <button type="button" class="btn" data-action="close" data-outcome="not_bought">不買了</button>
          <button type="button" class="btn" data-action="close" data-outcome="shelved">先擱置</button>`}
      <button type="button" class="btn btn-ghost" data-action="delete-case">刪除案件</button>
    </div>` : ""}
  </article>`;
}

// ---------- 事件 ----------

$("createAccountForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("accountNameInput").value.trim();
  if (!name) return;
  if (!supabase) { showMessage("還沒連上資料庫，請重新整理頁面再試。"); return; }
  showMessage("建立中…");
  const key = crypto.randomUUID() + crypto.randomUUID();
  const { data, error } = await supabase
    .from("profiles")
    .insert({ name, device_key: key })
    .select("id, name")
    .single();
  if (error) {
    showMessage(error.code === "23505" ? "這個姓名已被使用，換一個吧。" : "建立帳號失敗：" + error.message);
    return;
  }
  identity = { id: data.id, name: data.name, key };
  saveIdentity();
  renderAuth();
  await refreshAll();
});

$("renameBtn").addEventListener("click", async () => {
  const name = prompt("新的姓名：", identity.name)?.trim();
  if (!name || name === identity.name) return;
  const { error } = await supabase.from("profiles").update({ name }).eq("id", identity.id);
  if (error) {
    showMessage(error.code === "23505" ? "這個姓名已被使用。" : "改名失敗：" + error.message);
    return;
  }
  identity.name = name;
  nameById[identity.id] = name;
  saveIdentity();
  renderAuth();
  await refreshAll();
});

$("createGroupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("groupNameInput").value.trim();
  if (!name) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const { data, error } = await supabase
      .from("groups")
      .insert({ name, code, creator_id: identity.id })
      .select("id, code")
      .single();
    if (!error) {
      await supabase.from("group_members").insert({ group_id: data.id, profile_id: identity.id });
      $("groupNameInput").value = "";
      await refreshAll();
      showMessage(`小組建立完成，代碼是 ${data.code}，把代碼給朋友加入。`);
      return;
    }
    if (error.code !== "23505") {
      showMessage("建立小組失敗：" + error.message);
      return;
    }
  }
  showMessage("建立小組失敗，請再試一次。");
});

$("joinGroupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("groupCodeInput").value.trim().toUpperCase();
  if (code.length !== 6) {
    showMessage("代碼是 6 碼，請確認後再輸入。");
    return;
  }
  const { data: group } = await supabase
    .from("groups")
    .select("id, name")
    .eq("code", code)
    .maybeSingle();
  if (!group) {
    showMessage("找不到這個代碼的小組。");
    return;
  }
  const { error } = await supabase
    .from("group_members")
    .insert({ group_id: group.id, profile_id: identity.id });
  if (error && error.code !== "23505") {
    showMessage("加入失敗：" + error.message);
    return;
  }
  $("groupCodeInput").value = "";
  await refreshAll();
  showMessage(`已加入「${group.name}」。`);
});

$("createCaseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const priceRaw = $("casePriceInput").value;
  const { error } = await supabase.from("cases").insert({
    group_id: $("caseGroupSelect").value,
    proposer_id: identity.id,
    name: $("caseNameInput").value.trim(),
    price: priceRaw === "" ? null : Number(priceRaw),
    link: $("caseLinkInput").value.trim() || null,
    reason: $("caseReasonInput").value.trim() || null,
  });
  if (error) {
    showMessage("送出失敗：" + error.message);
    return;
  }
  e.target.reset();
  renderCaseFormGroups();
  await refreshAll();
});

$("groupFilter").addEventListener("change", renderCases);
$("statusFilter").addEventListener("change", renderCases);
$("refreshBtn").addEventListener("click", () => refreshAll().catch((err) => showMessage(err.message)));

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  const caseEl = btn.closest("[data-case]");
  const caseId = caseEl?.dataset.case;

  try {
    if (action === "copy-code") {
      await navigator.clipboard.writeText(btn.dataset.code);
      showMessage("代碼已複製：" + btn.dataset.code);
    } else if (action === "reset-code") {
      const code = randomCode();
      const { error } = await supabase.from("groups").update({ code }).eq("id", btn.dataset.group);
      if (error) throw error;
      await refreshAll();
      showMessage("新代碼是 " + code + "，舊代碼已失效。");
    } else if (action === "leave-group") {
      if (!confirm("確定要退出這個小組？")) return;
      const { error } = await supabase
        .from("group_members")
        .delete()
        .eq("group_id", btn.dataset.group)
        .eq("profile_id", identity.id);
      if (error) throw error;
      await refreshAll();
    } else if (action === "vote") {
      const reason = caseEl.querySelector('[data-role="vote-reason"]').value.trim() || null;
      const { error } = await supabase.from("votes").upsert(
        { case_id: caseId, profile_id: identity.id, choice: btn.dataset.choice, reason },
        { onConflict: "case_id,profile_id" }
      );
      if (error) throw error;
      await refreshAll();
    } else if (action === "retract") {
      const { error } = await supabase
        .from("votes")
        .delete()
        .eq("case_id", caseId)
        .eq("profile_id", identity.id);
      if (error) throw error;
      await refreshAll();
    } else if (action === "close") {
      const { error } = await supabase
        .from("cases")
        .update({ status: "closed", outcome: btn.dataset.outcome })
        .eq("id", caseId);
      if (error) throw error;
      await refreshAll();
    } else if (action === "reopen") {
      const { error } = await supabase
        .from("cases")
        .update({ status: "pending", outcome: null })
        .eq("id", caseId);
      if (error) throw error;
      await refreshAll();
    } else if (action === "delete-case") {
      if (!confirm("確定要刪除這個案件？")) return;
      const { error } = await supabase.from("cases").delete().eq("id", caseId);
      if (error) throw error;
      await refreshAll();
    } else if (action === "delete-comment") {
      const { error } = await supabase.from("comments").delete().eq("id", btn.dataset.comment);
      if (error) throw error;
      await refreshAll();
    }
  } catch (err) {
    showMessage("操作失敗：" + err.message);
  }
});

document.addEventListener("submit", async (e) => {
  const form = e.target.closest('[data-role="comment-form"]');
  if (!form) return;
  e.preventDefault();
  const caseId = form.closest("[data-case]").dataset.case;
  const body = form.querySelector("input").value.trim();
  if (!body) return;
  const { error } = await supabase
    .from("comments")
    .insert({ case_id: caseId, profile_id: identity.id, body });
  if (error) {
    showMessage("留言失敗：" + error.message);
    return;
  }
  await refreshAll();
});

init().catch((err) => showMessage("載入失敗：" + err.message));

const token = new URLSearchParams(location.search).get("token") || "";
let latestState = null;
const $ = (id) => document.getElementById(id);

async function getState() {
  const response = await fetch(`/api/state?token=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`state HTTP ${response.status}`);
  return response.json();
}

function setMessage(text, error = false) { $("message").textContent = text; $("message").classList.toggle("error", error); }

function render(state) {
  latestState = state;
  const vm = state.viewModel;
  $("connection").textContent = state.connected ? "已连接插件" : "等待插件连接";
  $("connection").classList.toggle("connected", Boolean(state.connected));
  const readonly = $("readonly");
  if (!vm) { readonly.textContent = state.connected ? "已连接，等待插件发布脱敏 ViewModel…" : "等待插件与 companion 通道连接…"; readonly.classList.add("readonly"); return; }
  const allowed = Array.isArray(vm.allowedIntents) ? vm.allowedIntents : [];
  readonly.textContent = vm.controlEnabled ? "宿主已明确授权播控。" : "只读模式：当前宿主没有授权播控，控制按钮已禁用。";
  readonly.classList.toggle("readonly", !vm.controlEnabled);
  $("phase").textContent = ({ idle: "未加入", joined: "已加入", reconnecting: "重连中", disconnected: "已断开", ended: "已结束" })[vm.phase] || String(vm.phase || "—");
  $("room").textContent = vm.roomId || "—";
  $("role").textContent = vm.isHost ? "房主" : vm.memberId ? "成员" : "—";
  $("revision").textContent = String(vm.revision ?? 0);
  const list = $("member-list"); list.replaceChildren();
  for (const member of vm.members || []) {
    const li = document.createElement("li"); const name = document.createElement("span"); name.textContent = member.name || member.memberId; li.append(name);
    if (member.isSelf) { const self = document.createElement("span"); self.className = "self"; self.textContent = "（我）"; li.append(self); } list.append(li);
  }
  $("members-empty").hidden = (vm.members || []).length > 0;
  const peer = vm.peer; $("peer-empty").hidden = Boolean(peer); $("peer").hidden = !peer;
  if (peer) { $("peer-song").textContent = peer.songId || "—"; $("peer-status").textContent = peer.playStatus || "—"; $("peer-progress").textContent = `${Number(peer.progressMs || 0).toLocaleString()} ms`; }
  $("control-note").textContent = vm.controlEnabled ? `可发送：${allowed.join("、") || "无"}` : "只读：不会发送控制 intent。";
  for (const button of document.querySelectorAll("[data-action]")) { const action = button.dataset.action; button.disabled = !state.connected || !allowed.includes(action); }
}

async function refresh() { try { render(await getState()); } catch (error) { $( "connection" ).textContent = "本地页面失去连接"; $( "connection" ).classList.remove("connected"); setMessage(error.message, true); } }

async function sendAction(action) {
  const vm = latestState?.viewModel; if (!vm) return setMessage("尚无 ViewModel", true);
  const body = { action, revision: vm.revision };
  if (action === "seek") { body.positionMs = Number($("seek-position").value); if (!Number.isFinite(body.positionMs) || body.positionMs < 0) return setMessage("请输入非负毫秒数", true); }
  if (action === "replaceQueue") { body.trackIds = $("queue-ids").value.split(",").map((x) => x.trim()).filter(Boolean); if (!body.trackIds.length) return setMessage("请输入歌曲 ID", true); }
  try { const response = await fetch(`/api/intent?token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json", "x-companion-token": token }, body: JSON.stringify(body) }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`); setMessage(`已发送 ${action}（${payload.messageId}），等待宿主回执`); } catch (error) { setMessage(`发送失败：${error.message}`, true); }
}

for (const button of document.querySelectorAll("[data-action]")) button.addEventListener("click", () => sendAction(button.dataset.action));
refresh(); setInterval(refresh, 800);

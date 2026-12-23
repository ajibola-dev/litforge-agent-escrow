/* ForgeEscrow frontend — reads live chain state, never fakes data.
   Write actions require: deployed contract in config.js + connected wallet
   on LiteForge (chain 4441). */
(function () {
  "use strict";
  const cfg = window.FORGE_ESCROW_CONFIG;
  const $ = (id) => document.getElementById(id);

  const ABI = [
    "function taskCount() view returns (uint256)",
    "function pendingWithdrawals(address) view returns (uint256)",
    "function createTask(address agent, address arbiter, bytes32 metadataHash, string metadataURI, uint64 deadline, uint64 reviewPeriod, uint64 arbiterWindow) payable returns (uint256)",
    "function submitProof(uint256 taskId, bytes32 proofHash, string proofURI)",
    "function approveTask(uint256 taskId)",
    "function claimAfterReview(uint256 taskId)",
    "function refundAfterDeadline(uint256 taskId)",
    "function disputeTask(uint256 taskId)",
    "function resolveDispute(uint256 taskId, uint256 agentBasisPoints)",
    "function resolveDisputeByTimeout(uint256 taskId)",
    "function withdraw()",
    "function getTask(uint256 taskId) view returns (tuple(address client, address agent, address arbiter, uint256 amount, bytes32 metadataHash, string metadataURI, bytes32 proofHash, string proofURI, uint64 createdAt, uint64 deadline, uint64 reviewPeriod, uint64 proofSubmittedAt, uint64 reviewEndsAt, uint64 arbiterWindow, uint64 disputedAt, uint64 arbiterDeadline, uint8 state))",
    "function getReputation(address agent) view returns (tuple(uint256 completedTasks, uint256 refundedTasks, uint256 disputedTasks, uint256 resolvedTasks, uint256 timeoutResolvedTasks, uint256 totalEarned, uint256 totalRefunded))",
  ];

  const STATES = [
    { name: "Funded", cls: "stamp-funded" },
    { name: "Proof submitted", cls: "stamp-proof" },
    { name: "Disputed", cls: "stamp-disputed" },
    { name: "Released", cls: "stamp-released" },
    { name: "Refunded", cls: "stamp-refunded" },
    { name: "Resolved", cls: "stamp-resolved" },
    { name: "Resolved by timeout (50/50)", cls: "stamp-resolved" },
  ];

  const deployed = /^0x[0-9a-fA-F]{40}$/.test(cfg.contractAddress || "");
  let account = null;
  let signer = null;
  let readContract = null;
  let writeContract = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function short(addr) {
    return addr ? addr.slice(0, 6) + "…" + addr.slice(-4) : "—";
  }
  function fmtZk(wei) {
    return Number(ethers.formatEther(wei)).toLocaleString(undefined, { maximumFractionDigits: 6 }) + " zkLTC";
  }
  function fmtTime(unixSeconds) {
    const n = Number(unixSeconds);
    if (!n) return "—";
    return new Date(n * 1000).toLocaleString(undefined, {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
  }
  function setStatus(msg, kind) {
    const el = $("statusBanner");
    el.textContent = msg;
    el.className = "status-banner" + (kind ? " " + kind : "");
  }
  function logTx(label, hash) {
    const log = $("txLog");
    if (log.querySelector(".empty-note")) log.innerHTML = "";
    const li = document.createElement("li");
    li.innerHTML = esc(label) + " · " +
      (hash
        ? '<a href="' + cfg.explorerUrl + "/tx/" + hash + '" target="_blank" rel="noreferrer">' + short(hash) + "</a>"
        : "pending…");
    log.prepend(li);
    return li;
  }

  function refreshButtons() {
    const ready = deployed && !!account;
    $("createBtn").disabled = !ready;
    $("reputationBtn").disabled = !deployed;
    $("withdrawBtn").disabled = !ready;
  }

  async function initReads() {
    if (typeof ethers === "undefined") {
      setStatus("Could not load the ethers library from CDN. Check your connection and reload.", "warn");
      $("taskBoard").innerHTML = '<p class="empty-note">Library failed to load — no chain data shown.</p>';
      return;
    }
    if (!deployed) {
      $("contractLabel").textContent = "Not deployed yet";
      setStatus("Contract not deployed yet. Deploy to LiteForge, paste the address into frontend/config.js, and this desk goes live. No data is shown until then.", "warn");
      $("taskBoard").innerHTML =
        '<p class="empty-note">Empty ledger — honestly empty. Once the contract is deployed and its address is set in <code>config.js</code>, live tasks appear here.</p>';
      refreshButtons();
      return;
    }
    $("contractLabel").innerHTML =
      '<a href="' + cfg.explorerUrl + "/address/" + cfg.contractAddress + '" target="_blank" rel="noreferrer">' +
      short(cfg.contractAddress) + "</a>";
    const rpc = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId);
    readContract = new ethers.Contract(cfg.contractAddress, ABI, rpc);
    setStatus(account ? "Connected. Reading live LiteForge state." : "Reading live LiteForge state. Connect a wallet to act.", "ok");
    refreshButtons();
    await refreshBoard();
  }

  async function refreshBoard() {
    if (!readContract) return;
    try {
      const count = await readContract.taskCount();
      $("taskCountLabel").textContent = count.toString();
      if (count === 0n) {
        $("taskBoard").innerHTML = '<p class="empty-note">Contract is live but no tasks exist yet. Fund the first one.</p>';
        return;
      }
      const ids = [];
      for (let i = count; i > 0n && ids.length < 12; i--) ids.push(i);
      const tasks = await Promise.all(ids.map((id) => readContract.getTask(id)));
      $("taskBoard").innerHTML = tasks.map((t, i) => taskCard(ids[i], t)).join("");
      bindTaskActions();
    } catch (err) {
      $("taskBoard").innerHTML =
        '<p class="empty-note">Could not read tasks from LiteForge RPC: ' + esc(err.shortMessage || err.message) + "</p>";
    }
    await refreshPending();
  }

  async function refreshPending() {
    if (!readContract || !account) { $("pendingLabel").textContent = "—"; return; }
    try {
      const pending = await readContract.pendingWithdrawals(account);
      $("pendingLabel").textContent = fmtZk(pending);
      $("withdrawBtn").disabled = pending === 0n;
    } catch (_) { $("pendingLabel").textContent = "read error"; }
  }

  function roleOf(task) {
    if (!account) return null;
    const me = account.toLowerCase();
    if (task.client.toLowerCase() === me) return "client";
    if (task.agent.toLowerCase() === me) return "agent";
    if (task.arbiter.toLowerCase() === me) return "arbiter";
    return "observer";
  }

  function taskCard(id, t) {
    const state = STATES[Number(t.state)] || { name: "Unknown", cls: "" };
    const now = Math.floor(Date.now() / 1000);
    const role = roleOf(t);
    let actions = "";

    if (account && role && role !== "observer") {
      if (Number(t.state) === 0 && role === "agent" && now <= Number(t.deadline)) {
        actions =
          '<input data-proof-text="' + id + '" placeholder="Proof summary (hashed on-chain)" />' +
          '<input data-proof-uri="' + id + '" placeholder="Proof URI (optional)" />' +
          '<button class="btn btn-amber btn-small" data-action="proof" data-id="' + id + '">Submit proof</button>';
      } else if (Number(t.state) === 0 && role === "client" && now > Number(t.deadline)) {
        actions = '<button class="btn btn-small" data-action="refund" data-id="' + id + '">Refund (deadline passed)</button>';
      } else if (Number(t.state) === 1 && role === "client") {
        actions =
          '<button class="btn btn-amber btn-small" data-action="approve" data-id="' + id + '">Approve &amp; release</button>' +
          (now < Number(t.reviewEndsAt)
            ? '<button class="btn btn-small btn-danger" data-action="dispute" data-id="' + id + '">Dispute</button>'
            : "");
      } else if (Number(t.state) === 1 && role === "agent" && now >= Number(t.reviewEndsAt)) {
        actions = '<button class="btn btn-amber btn-small" data-action="claim" data-id="' + id + '">Claim (review ended)</button>';
      } else if (Number(t.state) === 2 && role === "arbiter" && now <= Number(t.arbiterDeadline)) {
        actions =
          '<input data-bps="' + id + '" type="number" min="0" max="100" step="1" placeholder="Agent share %" />' +
          '<button class="btn btn-amber btn-small" data-action="resolve" data-id="' + id + '">Resolve dispute</button>';
      } else if (Number(t.state) === 2 && (role === "client" || role === "agent") && now > Number(t.arbiterDeadline)) {
        actions = '<button class="btn btn-amber btn-small" data-action="timeout" data-id="' + id + '">Settle 50/50 (arbiter window expired)</button>';
      }
    }

    const uriRow = (label, uri) =>
      uri ? "<div><dt>" + label + '</dt><dd><a href="' + esc(uri) + '" target="_blank" rel="noreferrer">' + esc(uri.slice(0, 42)) + "</a></dd></div>" : "";

    return (
      '<article class="task-card">' +
      '<div class="stamp ' + state.cls + '">' + state.name + "</div>" +
      '<div class="task-top"><b>Task #' + id + '</b><span class="task-amount">' + fmtZk(t.amount) + "</span></div>" +
      '<dl class="task-rows">' +
      "<div><dt>Client</dt><dd>" + short(t.client) + "</dd></div>" +
      "<div><dt>Agent</dt><dd>" + short(t.agent) + "</dd></div>" +
      "<div><dt>Arbiter</dt><dd>" + short(t.arbiter) + "</dd></div>" +
      "<div><dt>Proof deadline</dt><dd>" + fmtTime(t.deadline) + "</dd></div>" +
      (Number(t.reviewEndsAt) ? "<div><dt>Review ends</dt><dd>" + fmtTime(t.reviewEndsAt) + "</dd></div>" : "") +
      (Number(t.arbiterDeadline) ? "<div><dt>Arbiter deadline</dt><dd>" + fmtTime(t.arbiterDeadline) + "</dd></div>" : "") +
      "<div><dt>Spec hash</dt><dd>" + short(t.metadataHash) + "</dd></div>" +
      (t.proofHash !== ethers.ZeroHash ? "<div><dt>Proof hash</dt><dd>" + short(t.proofHash) + "</dd></div>" : "") +
      uriRow("Spec URI", t.metadataURI) +
      uriRow("Proof URI", t.proofURI) +
      "</dl>" +
      (actions ? '<div class="task-actions">' + actions + "</div>" : "") +
      (role ? '<p class="role-note">You are the ' + role + " on this task.</p>" : "") +
      "</article>"
    );
  }

  async function send(label, fn) {
    if (!writeContract) { setStatus("Connect your wallet on LiteForge first.", "warn"); return; }
    const li = logTx(label, null);
    try {
      const tx = await fn(writeContract);
      li.innerHTML = esc(label) + ' · <a href="' + cfg.explorerUrl + "/tx/" + tx.hash +
        '" target="_blank" rel="noreferrer">' + short(tx.hash) + "</a> · confirming…";
      await tx.wait();
      li.innerHTML = esc(label) + ' · <a href="' + cfg.explorerUrl + "/tx/" + tx.hash +
        '" target="_blank" rel="noreferrer">' + short(tx.hash) + "</a> · confirmed ✓";
      await refreshBoard();
    } catch (err) {
      li.textContent = label + " · failed: " + (err.shortMessage || err.reason || err.message);
    }
  }

  function bindTaskActions() {
    document.querySelectorAll("[data-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = BigInt(btn.dataset.id);
        const action = btn.dataset.action;
        if (action === "approve") send("Approve task #" + id, (c) => c.approveTask(id));
        else if (action === "dispute") send("Dispute task #" + id, (c) => c.disputeTask(id));
        else if (action === "claim") send("Claim task #" + id, (c) => c.claimAfterReview(id));
        else if (action === "refund") send("Refund task #" + id, (c) => c.refundAfterDeadline(id));
        else if (action === "timeout") send("Timeout-settle task #" + id + " (50/50)", (c) => c.resolveDisputeByTimeout(id));
        else if (action === "proof") {
          const text = document.querySelector('[data-proof-text="' + id + '"]').value.trim();
          const uri = document.querySelector('[data-proof-uri="' + id + '"]').value.trim();
          if (!text) { setStatus("Write a proof summary first — its hash goes on-chain.", "warn"); return; }
          const hash = ethers.keccak256(ethers.toUtf8Bytes(text));
          send("Submit proof #" + id, (c) => c.submitProof(id, hash, uri));
        } else if (action === "resolve") {
          const pct = Number(document.querySelector('[data-bps="' + id + '"]').value);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            setStatus("Enter the agent share as a percentage between 0 and 100.", "warn");
            return;
          }
          send("Resolve task #" + id + " (" + pct + "% to agent)", (c) =>
            c.resolveDispute(id, Math.round(pct * 100)));
        }
      });
    });
  }

  async function ensureChain() {
    if (!window.ethereum) throw new Error("No EVM wallet found. Install MetaMask or Rabby.");
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: cfg.chainIdHex }],
      });
    } catch (err) {
      if (err.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: cfg.chainIdHex,
            chainName: cfg.chainName,
            nativeCurrency: { name: cfg.currencySymbol, symbol: cfg.currencySymbol, decimals: 18 },
            rpcUrls: [cfg.rpcUrl],
            blockExplorerUrls: [cfg.explorerUrl],
          }],
        });
      } else throw err;
    }
  }

  async function connect() {
    try {
      if (!window.ethereum) { setStatus("No EVM wallet found in this browser. Install MetaMask or Rabby, then reload.", "warn"); return; }
      await ensureChain();
      const provider = new ethers.BrowserProvider(window.ethereum);
      signer = await provider.getSigner();
      account = await signer.getAddress();
      $("accountLabel").textContent = short(account);
      $("connectBtn").textContent = "Connected";
      if (deployed) writeContract = new ethers.Contract(cfg.contractAddress, ABI, signer);
      setStatus(deployed ? "Connected on LiteForge. Fresh test wallet only — zkLTC here has no value."
                         : "Wallet connected, but the contract is not deployed yet (see config.js).", deployed ? "ok" : "warn");
      refreshButtons();
      await refreshBoard();
    } catch (err) {
      setStatus("Connection failed: " + (err.shortMessage || err.message), "warn");
    }
  }

  $("connectBtn").addEventListener("click", connect);
  $("switchBtn").addEventListener("click", async () => {
    try { await ensureChain(); setStatus("LiteForge network is selected in your wallet.", "ok"); }
    catch (err) { setStatus("Network switch failed: " + (err.shortMessage || err.message), "warn"); }
  });
  $("refreshBtn").addEventListener("click", refreshBoard);
  $("withdrawBtn").addEventListener("click", () => send("Withdraw", (c) => c.withdraw()));

  $("createForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const agent = String(f.get("agent")).trim();
    const arbiter = String(f.get("arbiter")).trim();
    if (!ethers.isAddress(agent) || !ethers.isAddress(arbiter)) {
      setStatus("Agent and arbiter must be valid 0x addresses.", "warn");
      return;
    }
    const deadline = Math.floor(Date.now() / 1000) + Number(f.get("deadlineDays")) * 86400;
    const reviewPeriod = Number(f.get("reviewHours")) * 3600;
    const arbiterWindow = Number(f.get("arbiterDays") || 7) * 86400;
    const metadataHash = ethers.keccak256(ethers.toUtf8Bytes(String(f.get("spec")).trim()));
    const value = ethers.parseEther(String(f.get("amount")));
    send("Fund task for " + short(agent), (c) =>
      c.createTask(agent, arbiter, metadataHash, String(f.get("metadataURI") || "").trim(),
        deadline, reviewPeriod, arbiterWindow, { value }));
  });

  $("reputationForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const addr = String(new FormData(e.target).get("agent")).trim();
    const box = $("reputationResult");
    if (!ethers.isAddress(addr)) { box.innerHTML = '<p class="empty-note">That is not a valid 0x address.</p>'; return; }
    if (!readContract) { box.innerHTML = '<p class="empty-note">Contract not deployed yet — no reputation to read.</p>'; return; }
    box.innerHTML = '<p class="empty-note">Reading from LiteForge…</p>';
    try {
      const r = await readContract.getReputation(addr);
      box.innerHTML =
        '<div class="rep-grid">' +
        cell(r.completedTasks, "Completed") + cell(r.refundedTasks, "Refunded") +
        cell(r.disputedTasks, "Disputed") + cell(r.resolvedTasks, "Resolved") + cell(r.timeoutResolvedTasks, "Timeout-resolved") +
        cell(fmtZk(r.totalEarned), "Total earned") + cell(fmtZk(r.totalRefunded), "Total refunded") +
        "</div>" +
        '<p class="role-note">Record for ' + esc(short(addr)) + " · read live from contract.</p>";
    } catch (err) {
      box.innerHTML = '<p class="empty-note">Read failed: ' + esc(err.shortMessage || err.message) + "</p>";
    }
    function cell(v, label) {
      return '<div class="rep-cell"><b>' + esc(v.toString()) + "</b><span>" + label + "</span></div>";
    }
  });

  if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => window.location.reload());
    window.ethereum.on("chainChanged", () => window.location.reload());
  }

  initReads();
})();

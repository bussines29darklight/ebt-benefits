const ADMIN_PHONE = "0956032087";
const ADMIN_PASS = "admin123";
const ADMIN_TELEBIRR_PHONE = "0956032087";
const MIN_DEPOSIT = 500;
const MAX_DEPOSIT = 10000;
const DEPOSIT_STEP = 500;
const MIN_WITHDRAWAL = 500;
const MIN_INVITES_FOR_WITHDRAWAL = 2;
const GIVE_RATE = 0.1; // 500 -> 50, 1000 -> 100, ...
const DAILY_REWARD_RATE = 0.1; // 10% of given base every 24 hours
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const REFERRAL_BONUS = 50; // 50 ETB ONLY when invited user's first deposit is approved by admin

function isValidEthPhone(phone) {
  return /^09\d{8}$/.test(phone);
}

function getGiveAmount(depositAmount) {
  return Number((Number(depositAmount || 0) * GIVE_RATE).toFixed(2));
}

function showAlert(text, type = "success") {
  const box = document.getElementById("alertBox");
  box.textContent = text;
  box.className = `msg ${type}`;
  setTimeout(() => {
    box.className = "msg";
  }, 3500);
}

function toggleBox(id) {
  if (id === "withdrawBox") {
    const phone = localStorage.getItem("activeUser");
    const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
    const user = users[phone];
    const approvedInvites = Number(user?.inviteCount || 0);
    if (approvedInvites < MIN_INVITES_FOR_WITHDRAWAL) {
      return showAlert(
        `Withdrawal blocked: You need at least ${MIN_INVITES_FOR_WITHDRAWAL} approved invites first (Approved invites: ${approvedInvites}).`,
        "error"
      );
    }
  }
  document.getElementById(id).classList.toggle("hidden");
}

function updateNav() {
  const role = localStorage.getItem("sessionRole");
  document.getElementById("guestNav").classList.toggle("hidden", Boolean(role));
  document.getElementById("userNav").classList.toggle("hidden", role !== "user");
  document.getElementById("adminNav").classList.toggle("hidden", role !== "admin");
}

function showView(viewId) {
  ["registerView", "loginView", "dashboardView", "adminView"].forEach((id) => {
    document.getElementById(id).classList.add("hidden");
  });
  document.getElementById(viewId).classList.remove("hidden");
  updateNav();
}

function applyInviteFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const invite = params.get("invite");
  if (invite) {
    const input = document.getElementById("regInvite");
    if (input) input.value = invite.trim().toUpperCase();
  }
}

function getInviteLink(code) {
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}?invite=${encodeURIComponent(code)}`;
}

// 24-hour reward goes ONLY to rewardBalance (never mixed into deposit base)
function process24HourRewards(users) {
  let changed = false;
  const now = Date.now();

  Object.keys(users).forEach((phone) => {
    const u = users[phone];
    if (!u || u.status === "Suspended") return;

    const givenBase = Number(u.totalGiven || 0);
    if (givenBase <= 0) return;

    if (!u.lastRewardTime) {
      u.lastRewardTime = now;
      changed = true;
      return;
    }

    const elapsed = now - Number(u.lastRewardTime);
    if (elapsed >= TWENTY_FOUR_HOURS_MS) {
      const periods = Math.floor(elapsed / TWENTY_FOUR_HOURS_MS);
      const rewardPerPeriod = Number((givenBase * DAILY_REWARD_RATE).toFixed(2));
      const totalAdded = Number((rewardPerPeriod * periods).toFixed(2));
      u.rewardBalance = Number((Number(u.rewardBalance || 0) + totalAdded).toFixed(2));
      u.lastRewardTime = Number(u.lastRewardTime) + periods * TWENTY_FOUR_HOURS_MS;
      changed = true;
    }
  });

  return changed;
}

function registerUser() {
  const phone = document.getElementById("regPhone").value.trim();
  const pass = document.getElementById("regPass").value;
  const confirm = document.getElementById("regConfirm").value;
  const invitedBy = document.getElementById("regInvite").value.trim().toUpperCase();

  if (!isValidEthPhone(phone)) {
    return showAlert("Phone number must be 10 digits starting with 09 (09********).", "error");
  }
  if (!pass) {
    return showAlert("Please enter password.", "error");
  }
  if (pass !== confirm) {
    return showAlert("Passwords do not match.", "error");
  }

  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (users[phone]) {
    return showAlert("Phone number already registered.", "error");
  }

  users[phone] = {
    pass,
    approvedDepositBase: 0, // previous + new approved deposit = constant base
    rewardBalance: 0, // holds 24h reward + invite reward only (for withdrawal)
    totalGiven: 0,
    status: "Active",
    invitedBy: invitedBy || "-",
    inviteCount: 0,
    referralBonusPaid: false,
    referralEarnings: 0,
    lastRewardTime: null,
    code: "U" + Math.random().toString(36).substring(2, 9).toUpperCase(),
    deposits: [],
    withdrawals: [],
  };

  localStorage.setItem("ebtUsers", JSON.stringify(users));
  document.getElementById("loginPhone").value = phone;
  showView("loginView");
  showAlert("Registration successful. Please login.", "success");
}

function loginUser() {
  const phone = document.getElementById("loginPhone").value.trim();
  const pass = document.getElementById("loginPass").value;

  if (phone === ADMIN_PHONE && pass === ADMIN_PASS) {
    localStorage.setItem("sessionRole", "admin");
    localStorage.removeItem("activeUser");
    renderAdmin();
    showView("adminView");
    return showAlert("Logged in as Admin.", "success");
  }

  if (!isValidEthPhone(phone)) {
    return showAlert("Phone number must be 10 digits starting with 09 (09********).", "error");
  }

  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone] || users[phone].pass !== pass) {
    return showAlert("Invalid phone number or password.", "error");
  }

  if (users[phone].status === "Suspended") {
    return showAlert("Your account is suspended by Admin.", "error");
  }

  localStorage.setItem("sessionRole", "user");
  localStorage.setItem("activeUser", phone);
  renderDashboard();
  showView("dashboardView");
}

function renderDashboard() {
  const phone = localStorage.getItem("activeUser");
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");

  if (process24HourRewards(users)) {
    localStorage.setItem("ebtUsers", JSON.stringify(users));
  }

  const user = users[phone];
  if (!user) return;

  if (user.status === "Suspended") {
    logout();
    return showAlert("Your account is suspended.", "error");
  }

  user.deposits = user.deposits || [];
  user.withdrawals = user.withdrawals || [];
  const approvedInvites = Number(user.inviteCount || 0);
  const givenAmount = Number(user.totalGiven || 0);
  const depositBase = Number(user.approvedDepositBase || 0);
  const rewardBal = Number(user.rewardBalance || 0);

  const receiverEl = document.getElementById("telebirrReceiver");
  if (receiverEl) {
    receiverEl.textContent = ADMIN_TELEBIRR_PHONE;
  }

  document.getElementById("dashPhone").textContent = phone;
  document.getElementById("dashStatus").textContent = user.status || "Active";
  document.getElementById("rewardBalAmount").textContent = rewardBal.toFixed(2);
  document.getElementById("rewardSummary").textContent = rewardBal.toFixed(2);
  document.getElementById("depositBaseAmount").textContent = depositBase.toFixed(2);
  document.getElementById("totalGiven").textContent = givenAmount.toFixed(2);
  document.getElementById("dailyReward").textContent = (givenAmount * DAILY_REWARD_RATE).toFixed(2);
  document.getElementById("referralEarnings").textContent = Number(user.referralEarnings || 0).toFixed(2);
  document.getElementById("referralCount").textContent = approvedInvites;
  document.getElementById("withdrawInviteCount").textContent = approvedInvites;
  document.getElementById("myInviteCode").textContent = user.code;
  document.getElementById("myInviteLink").textContent = getInviteLink(user.code);

  const depEl = document.getElementById("depositList");
  if (user.deposits.length === 0) {
    depEl.innerHTML = `<p class="sub" style="margin-bottom:0;">No deposit requests submitted yet.</p>`;
  } else {
    depEl.innerHTML = user.deposits
      .map(
        (d) => `
          <div class="req-item">
            <div><strong>${Number(d.amount).toFixed(2)} ETB</strong> (Give: ${getGiveAmount(d.amount).toFixed(2)} ETB | To: ${d.receiver || ADMIN_TELEBIRR_PHONE} | From: ${d.telebirrPhone || "-"}) — <span>${d.status}</span></div>
            <div style="color:#9ca3af;font-size:0.8rem;">${d.date}</div>
            ${d.image ? `<img src="${d.image}" alt="Telebirr receipt" />` : ""}
          </div>
        `
      )
      .join("");
  }

  const withEl = document.getElementById("withdrawList");
  if (user.withdrawals.length === 0) {
    withEl.innerHTML = `<p class="sub" style="margin-bottom:0;">No withdrawal requests submitted yet.</p>`;
  } else {
    withEl.innerHTML = user.withdrawals
      .map(
        (w) => `
          <div class="req-item">
            <div><strong>${Number(w.amount).toFixed(2)} ETB</strong> (From Reward | Telebirr: ${w.telebirrPhone || "-"}) — <span>${w.status}</span></div>
            <div style="color:#9ca3af;font-size:0.8rem;">${w.date}</div>
          </div>
        `
      )
      .join("");
  }
}

function resizeImageFile(file, callback) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxWidth = 600;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL("image/jpeg", 0.65));
    };
    img.onerror = () => callback("");
    img.src = e.target.result;
  };
  reader.onerror = () => callback("");
  reader.readAsDataURL(file);
}

function submitDeposit() {
  const amount = parseFloat(document.getElementById("depAmount").value);
  const telebirrPhone = document.getElementById("depTelebirrPhone").value.trim();
  const fileInput = document.getElementById("depImage");

  const isValidTier =
    !isNaN(amount) &&
    amount >= MIN_DEPOSIT &&
    amount <= MAX_DEPOSIT &&
    amount % DEPOSIT_STEP === 0;

  if (!isValidTier) {
    return showAlert("Deposit must be between 500 and 10,000 ETB in steps of 500.", "error");
  }
  if (!isValidEthPhone(telebirrPhone)) {
    return showAlert("Telebirr phone number must be 10 digits starting with 09 (09********).", "error");
  }

  const phone = localStorage.getItem("activeUser");
  if (!phone) {
    return showAlert("Please login first.", "error");
  }

  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone]) {
    return showAlert("User account not found.", "error");
  }

  const saveRecord = (imageData = "") => {
    const reqId = "DEP_" + Date.now();
    users[phone].deposits = users[phone].deposits || [];
    users[phone].deposits.unshift({
      id: reqId,
      method: "Telebirr",
      receiver: ADMIN_TELEBIRR_PHONE,
      telebirrPhone,
      amount,
      giveAmount: getGiveAmount(amount),
      status: "Pending",
      date: new Date().toLocaleString(),
      image: imageData,
    });

    try {
      localStorage.setItem("ebtUsers", JSON.stringify(users));
    } catch (err) {
      return showAlert("Storage full. Try without image or clear old data.", "error");
    }

    document.getElementById("depTelebirrPhone").value = "";
    fileInput.value = "";
    document.getElementById("depositBox").classList.add("hidden");
    renderDashboard();
    showAlert(`Telebirr deposit request sent to ${ADMIN_TELEBIRR_PHONE}.`, "success");
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    resizeImageFile(fileInput.files[0], saveRecord);
  } else {
    saveRecord("");
  }
}

function submitWithdraw() {
  const phone = localStorage.getItem("activeUser");
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  const user = users[phone];

  const approvedInvites = Number(user?.inviteCount || 0);
  if (approvedInvites < MIN_INVITES_FOR_WITHDRAWAL) {
    return showAlert(
      `Withdrawal blocked: You need at least ${MIN_INVITES_FOR_WITHDRAWAL} approved invites to withdraw (Approved invites: ${approvedInvites}).`,
      "error"
    );
  }

  const amount = parseFloat(document.getElementById("withAmount").value);
  const telebirrPhone = document.getElementById("withTelebirrPhone").value.trim();

  if (isNaN(amount) || amount < MIN_WITHDRAWAL) {
    return showAlert(`Minimum withdrawal is ${MIN_WITHDRAWAL} ETB.`, "error");
  }
  if (!isValidEthPhone(telebirrPhone)) {
    return showAlert("Telebirr phone number must be 10 digits starting with 09 (09********).", "error");
  }

  const rewardBal = Number(user.rewardBalance || 0);
  if (rewardBal < amount) {
    return showAlert("Insufficient reward balance. Withdrawals can only be made from reward balance.", "error");
  }

  user.rewardBalance = Number((rewardBal - amount).toFixed(2));
  user.withdrawals = user.withdrawals || [];
  user.withdrawals.unshift({
    id: "WDR_" + Date.now(),
    source: "Reward Balance",
    amount,
    telebirrPhone,
    status: "Pending",
    date: new Date().toLocaleString(),
  });

  localStorage.setItem("ebtUsers", JSON.stringify(users));
  document.getElementById("withAmount").value = "";
  document.getElementById("withTelebirrPhone").value = "";
  document.getElementById("withdrawBox").classList.add("hidden");
  renderDashboard();
  showAlert("Reward withdrawal request submitted (Pending Admin review).", "success");
}

function renderAdmin() {
  showView("adminView");
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (process24HourRewards(users)) {
    localStorage.setItem("ebtUsers", JSON.stringify(users));
  }

  const phones = Object.keys(users);

  const usersContainer = document.getElementById("adminUsersList");
  if (phones.length === 0) {
    usersContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No registered users yet.</p>`;
  } else {
    usersContainer.innerHTML = phones
      .map((phone) => {
        const u = users[phone];
        const nextStatus = u.status === "Suspended" ? "Active" : "Suspended";
        return `
          <div class="req-item">
            <div><strong>Phone:</strong> ${phone} | <strong>Status:</strong> ${u.status || "Active"}</div>
            <div><strong>Reward Bal:</strong> ${Number(u.rewardBalance || 0).toFixed(2)} ETB | <strong>Deposit Base:</strong> ${Number(u.approvedDepositBase || 0).toFixed(2)} ETB | <strong>Given:</strong> ${Number(u.totalGiven || 0).toFixed(2)} ETB</div>
            <div style="color:#9ca3af;font-size:0.8rem;">Code: ${u.code} | Approved Invites: ${Number(u.inviteCount || 0)} | Invited By: ${u.invitedBy || "-"} | Ref Earned: ${Number(u.referralEarnings || 0).toFixed(2)} ETB</div>
            <div class="row-btns">
              <button class="btn btn-sm btn-gold" onclick="adminAddReward('${phone}', 100)">+100 Reward</button>
              <button class="btn btn-sm btn-primary" onclick="adminSetReward('${phone}')">Set Reward Bal</button>
              <button class="btn btn-sm ${u.status === "Suspended" ? "btn-green" : "btn-red"}" onclick="adminToggleStatus('${phone}', '${nextStatus}')">
                ${u.status === "Suspended" ? "Activate" : "Suspend"}
              </button>
              <button class="btn btn-sm btn-red" onclick="adminDeleteUser('${phone}')">Delete User</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  const depositsContainer = document.getElementById("adminDepositsList");
  const allDeposits = [];
  phones.forEach((phone) => {
    (users[phone].deposits || []).forEach((dep) => {
      allDeposits.push({ phone, ...dep });
    });
  });

  if (allDeposits.length === 0) {
    depositsContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No Telebirr deposit requests yet.</p>`;
  } else {
    depositsContainer.innerHTML = allDeposits
      .map(
        (d) => `
          <div class="req-item">
            <div><strong>User:</strong> ${d.phone} — <strong>${Number(d.amount).toFixed(2)} ETB</strong> (Give: ${getGiveAmount(d.amount).toFixed(2)} ETB) (${d.status})</div>
            <div style="color:#9ca3af;font-size:0.85rem;">To: ${d.receiver || ADMIN_TELEBIRR_PHONE} | From Telebirr: ${d.telebirrPhone || "-"}</div>
            <div style="color:#9ca3af;font-size:0.8rem;">${d.date}</div>
            ${d.image ? `<img src="${d.image}" alt="Telebirr receipt" />` : ""}
            ${
              d.status === "Pending"
                ? `
                  <div class="row-btns">
                    <button class="btn btn-sm btn-green" onclick="adminReviewDeposit('${d.phone}', '${d.id}', 'Approved')">Approve</button>
                    <button class="btn btn-sm btn-red" onclick="adminReviewDeposit('${d.phone}', '${d.id}', 'Rejected')">Reject</button>
                  </div>
                `
                : ""
            }
          </div>
        `
      )
      .join("");
  }

  const withdrawsContainer = document.getElementById("adminWithdrawsList");
  const allWithdraws = [];
  phones.forEach((phone) => {
    (users[phone].withdrawals || []).forEach((w) => {
      allWithdraws.push({ phone, ...w });
    });
  });

  if (allWithdraws.length === 0) {
    withdrawsContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No withdrawal requests yet.</p>`;
  } else {
    withdrawsContainer.innerHTML = allWithdraws
      .map(
        (w) => `
          <div class="req-item">
            <div><strong>User:</strong> ${w.phone} — <strong>${Number(w.amount).toFixed(2)} ETB</strong> (${w.status})</div>
            <div style="color:#9ca3af;font-size:0.85rem;">From Reward Bal | Telebirr: ${w.telebirrPhone || "-"}</div>
            <div style="color:#9ca3af;font-size:0.8rem;">${w.date}</div>
            ${
              w.status === "Pending"
                ? `
                  <div class="row-btns">
                    <button class="btn btn-sm btn-green" onclick="adminReviewWithdraw('${w.phone}', '${w.id}', 'Approved')">Approve</button>
                    <button class="btn btn-sm btn-red" onclick="adminReviewWithdraw('${w.phone}', '${w.id}', 'Rejected')">Reject & Refund</button>
                  </div>
                `
                : ""
            }
          </div>
        `
      )
      .join("");
  }
}

function adminDeleteUser(phone) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone]) return;

  if (!confirm(`Are you sure you want to delete user ${phone}?`)) return;

  delete users[phone];
  localStorage.setItem("ebtUsers", JSON.stringify(users));

  if (localStorage.getItem("activeUser") === phone) {
    localStorage.removeItem("activeUser");
  }

  renderAdmin();
  showAlert(`User ${phone} deleted.`, "success");
}

function adminAddReward(phone, addAmount) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone]) return;
  users[phone].rewardBalance = Number(Number(users[phone].rewardBalance || 0) + addAmount).toFixed(2);
  localStorage.setItem("ebtUsers", JSON.stringify(users));
  renderAdmin();
  showAlert(`Added ${addAmount} ETB to ${phone}'s reward balance.`, "success");
}

function adminSetReward(phone) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone]) return;
  const val = prompt(`Enter new reward balance (ETB) for ${phone}:`, users[phone].rewardBalance || 0);
  if (val === null) return;
  const num = parseFloat(val);
  if (isNaN(num) || num < 0) return showAlert("Invalid reward balance amount.", "error");
  users[phone].rewardBalance = Number(num.toFixed(2));
  localStorage.setItem("ebtUsers", JSON.stringify(users));
  renderAdmin();
  showAlert(`Updated reward balance for ${phone}.`, "success");
}

function adminToggleStatus(phone, newStatus) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  if (!users[phone]) return;
  users[phone].status = newStatus;
  localStorage.setItem("ebtUsers", JSON.stringify(users));
  renderAdmin();
  showAlert(`${phone} is now ${newStatus}.`, "success");
}

// Invite reward (50 ETB) goes ONLY to inviter's rewardBalance when invited user's deposit is approved
function creditInviterIfEligible(users, invitedUser) {
  if (!invitedUser.invitedBy || invitedUser.invitedBy === "-" || invitedUser.referralBonusPaid) {
    return;
  }

  const inviterPhone = Object.keys(users).find(
    (p) => users[p].code && users[p].code.toUpperCase() === invitedUser.invitedBy.toUpperCase()
  );

  if (!inviterPhone) return;

  users[inviterPhone].rewardBalance = Number(
    (Number(users[inviterPhone].rewardBalance || 0) + REFERRAL_BONUS).toFixed(2)
  );
  users[inviterPhone].referralEarnings = Number(
    (Number(users[inviterPhone].referralEarnings || 0) + REFERRAL_BONUS).toFixed(2)
  );
  users[inviterPhone].inviteCount = Number(users[inviterPhone].inviteCount || 0) + 1;
  invitedUser.referralBonusPaid = true;
}

// Second or subsequent approved deposit: previous deposit + new deposit = constant base
function adminReviewDeposit(phone, depId, decision) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  const user = users[phone];
  if (!user) return;

  const dep = (user.deposits || []).find((x) => x.id === depId);
  if (!dep || dep.status !== "Pending") return;

  dep.status = decision;
  if (decision === "Approved") {
    const newDepositAmt = Number(dep.amount || 0);
    const previousDepositBase = Number(user.approvedDepositBase || 0);
    const constantDepositBase = Number((previousDepositBase + newDepositAmt).toFixed(2));

    user.approvedDepositBase = constantDepositBase;
    user.totalGiven = getGiveAmount(constantDepositBase);

    if (!user.lastRewardTime) {
      user.lastRewardTime = Date.now();
    }
    creditInviterIfEligible(users, user);
  }

  localStorage.setItem("ebtUsers", JSON.stringify(users));
  renderAdmin();
  showAlert(`Deposit ${decision.toLowerCase()} for ${phone}.`, "success");
}

function adminReviewWithdraw(phone, wdrId, decision) {
  const users = JSON.parse(localStorage.getItem("ebtUsers") || "{}");
  const user = users[phone];
  if (!user) return;

  const wdr = (user.withdrawals || []).find((x) => x.id === wdrId);
  if (!wdr || wdr.status !== "Pending") return;

  wdr.status = decision;
  if (decision === "Rejected") {
    user.rewardBalance = Number((Number(user.rewardBalance || 0) + Number(wdr.amount || 0)).toFixed(2));
  }

  localStorage.setItem("ebtUsers", JSON.stringify(users));
  renderAdmin();
  showAlert(`Withdrawal ${decision.toLowerCase()} for ${phone}.`, "success");
}

function copyInvite() {
  const code = document.getElementById("myInviteCode").textContent;
  navigator.clipboard?.writeText(code);
  showAlert("Invitation code copied: " + code, "success");
}

function copyInviteLink() {
  const link = document.getElementById("myInviteLink").textContent;
  navigator.clipboard?.writeText(link);
  showAlert("Invitation link copied.", "success");
}

function logout() {
  localStorage.removeItem("sessionRole");
  localStorage.removeItem("activeUser");
  showView("loginView");
}

applyInviteFromUrl();

const savedRole = localStorage.getItem("sessionRole");
if (savedRole === "admin") {
  renderAdmin();
} else if (savedRole === "user" && localStorage.getItem("activeUser")) {
  renderDashboard();
  showView("dashboardView");
} else {
  showView("registerView");
}
const SUPABASE_URL = "https://ehnxpzmptqigvyfuzhae.supabase.co";
const SUPABASE_KEY = "sb_publishable_0vT6SNxxdzEHBYcbPMZIvw_7xLxnqAM";
const sb =
  window.supabase && typeof window.supabase.createClient === "function"
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

const ADMIN_PHONE = "0956032087";
const ADMIN_PASS = "admin123";
const ADMIN_TELEBIRR_PHONE = "0956032087";
const MIN_DEPOSIT = 500;
const MAX_DEPOSIT = 10000;
const DEPOSIT_STEP = 500;
const MIN_WITHDRAWAL = 500;
const MIN_INVITES_FOR_WITHDRAWAL = 2;
const GIVE_RATE = 0.1;
const DAILY_REWARD_RATE = 0.1;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const REFERRAL_BONUS = 50;

let currentUserPhone = localStorage.getItem("ebt_current_user") || null;

function isValidEthPhone(phone) {
  return /^09\d{8}$/.test(phone);
}

function getGiveAmount(depositAmount) {
  return Number((Number(depositAmount || 0) * GIVE_RATE).toFixed(2));
}

function showAlert(text, type = "success") {
  const box = document.getElementById("alertBox");
  if (box) {
    box.textContent = text;
    box.className = `msg ${type}`;
    setTimeout(() => {
      box.className = "msg";
    }, 5000);
  }
  if (type === "error") {
    alert(text);
  }
}

function showView(viewId) {
  ["registerView", "loginView", "dashboardView", "adminView"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });
  const target = document.getElementById(viewId);
  if (target) target.classList.remove("hidden");

  const guestNav = document.getElementById("guestNav");
  const userNav = document.getElementById("userNav");
  const adminNav = document.getElementById("adminNav");

  if (guestNav) guestNav.classList.add("hidden");
  if (userNav) userNav.classList.add("hidden");
  if (adminNav) adminNav.classList.add("hidden");

  if (viewId === "adminView") {
    if (adminNav) adminNav.classList.remove("hidden");
  } else if (viewId === "dashboardView") {
    if (userNav) userNav.classList.remove("hidden");
  } else {
    if (guestNav) guestNav.classList.remove("hidden");
  }
}

function toggleBox(boxId) {
  const box = document.getElementById(boxId);
  if (box) box.classList.toggle("hidden");
}

function buildInviteLink(code) {
  const baseUrl = window.location.href.split("?")[0].split("#")[0];
  return `${baseUrl}?ref=${encodeURIComponent(code)}`;
}

function applyInviteFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get("ref");
  if (ref) {
    const input = document.getElementById("regInvite");
    if (input) input.value = ref.trim().toUpperCase();
    showView("registerView");
  }
}

async function applyDailyRewardIfDue(user) {
  if (!sb) return user;
  const depositBase = Number(user.approved_deposit_base || 0);
  if (depositBase <= 0) return user;

  const now = Date.now();
  const lastTime = Number(user.last_reward_time || 0);

  if (!lastTime) {
    await sb.from("users").update({ last_reward_time: now }).eq("phone", user.phone);
    user.last_reward_time = now;
    return user;
  }

  const elapsed = now - lastTime;
  const periods = Math.floor(elapsed / TWENTY_FOUR_HOURS_MS);

  if (periods >= 1) {
    const dailyReward = Number((depositBase * DAILY_REWARD_RATE).toFixed(2));
    const added = Number((dailyReward * periods).toFixed(2));
    const newRewardBalance = Number((Number(user.reward_balance || 0) + added).toFixed(2));
    const newLastRewardTime = lastTime + periods * TWENTY_FOUR_HOURS_MS;

    const { data, error } = await sb
      .from("users")
      .update({
        reward_balance: newRewardBalance,
        last_reward_time: newLastRewardTime,
      })
      .eq("phone", user.phone)
      .select()
      .single();

    if (!error && data) return data;
  }
  return user;
}

async function registerUser() {
  try {
    if (!sb) {
      return showAlert(
        "Supabase SDK አልተጫነም! index.html ውስጥ supabase-js@2 መኖሩን ያረጋግጡ።",
        "error"
      );
    }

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

    showAlert("Creating account...", "success");

    const { data: existing, error: checkErr } = await sb
      .from("users")
      .select("phone")
      .eq("phone", phone)
      .maybeSingle();

    if (checkErr) {
      return showAlert("Database check error: " + checkErr.message, "error");
    }
    if (existing) {
      return showAlert("Phone number already registered.", "error");
    }

    const newUser = {
      phone,
      email: `${phone}@ebtbenefits.local`,
      password: pass,
      approved_deposit_base: 0,
      reward_balance: 0,
      total_given: 0,
      status: "Active",
      invited_by: invitedBy || "-",
      invite_count: 0,
      referral_bonus_paid: false,
      referral_earnings: 0,
      last_reward_time: null,
      invite_code: "U" + Math.random().toString(36).substring(2, 9).toUpperCase(),
    };

    const { error } = await sb.from("users").insert([newUser]);
    if (error) {
      return showAlert("Registration error: " + error.message, "error");
    }

    document.getElementById("loginPhone").value = phone;
    showView("loginView");
    showAlert("Registration successful. Please login.", "success");
  } catch (err) {
    showAlert("Error: " + err.message, "error");
  }
}

async function loginUser() {
  try {
    if (!sb) {
      return showAlert("Supabase SDK አልተጫነም!", "error");
    }

    const phone = document.getElementById("loginPhone").value.trim();
    const pass = document.getElementById("loginPass").value;

    if (phone === ADMIN_PHONE && pass === ADMIN_PASS) {
      localStorage.setItem("ebt_current_user", "ADMIN");
      currentUserPhone = "ADMIN";
      await renderAdmin();
      showAlert("Admin login successful.", "success");
      return;
    }

    const { data: user, error } = await sb
      .from("users")
      .select("*")
      .eq("phone", phone)
      .eq("password", pass)
      .maybeSingle();

    if (error) {
      return showAlert("Login error: " + error.message, "error");
    }
    if (!user) {
      return showAlert("Invalid phone number or password.", "error");
    }
    if (user.status === "Suspended") {
      return showAlert("Your account is suspended. Contact admin.", "error");
    }

    localStorage.setItem("ebt_current_user", user.phone);
    currentUserPhone = user.phone;
    await renderDashboard();
    showAlert("Login successful.", "success");
  } catch (err) {
    showAlert("Error: " + err.message, "error");
  }
}

function logout() {
  localStorage.removeItem("ebt_current_user");
  currentUserPhone = null;
  showView("loginView");
  showAlert("Logged out successfully.", "success");
}

async function renderDashboard() {
  if (!sb) {
    return showAlert("Supabase SDK አልተጫነም!", "error");
  }
  if (!currentUserPhone || currentUserPhone === "ADMIN") {
    return showView("loginView");
  }

  const { data: rawUser, error } = await sb
    .from("users")
    .select("*")
    .eq("phone", currentUserPhone)
    .maybeSingle();

  if (error || !rawUser) {
    return logout();
  }

  const user = await applyDailyRewardIfDue(rawUser);

  const rewardBal = Number(user.reward_balance || 0);
  const depositBase = Number(user.approved_deposit_base || 0);
  const totalGiven = Number(user.total_given || 0);
  const dailyReward = Number((depositBase * DAILY_REWARD_RATE).toFixed(2));
  const refEarnings = Number(user.referral_earnings || 0);
  const refCount = Number(user.invite_count || 0);

  document.getElementById("rewardBalAmount").textContent = rewardBal.toFixed(2);
  document.getElementById("depositBaseAmount").textContent = depositBase.toFixed(2);
  document.getElementById("totalGiven").textContent = totalGiven.toFixed(2);
  document.getElementById("dashPhone").textContent = user.phone;
  document.getElementById("dashStatus").textContent = user.status || "Active";
  document.getElementById("telebirrReceiver").textContent = ADMIN_TELEBIRR_PHONE;
  document.getElementById("withdrawInviteCount").textContent = refCount;
  document.getElementById("dailyReward").textContent = dailyReward.toFixed(2);
  document.getElementById("rewardSummary").textContent = rewardBal.toFixed(2);
  document.getElementById("referralEarnings").textContent = refEarnings.toFixed(2);
  document.getElementById("referralCount").textContent = refCount;
  document.getElementById("myInviteCode").textContent = user.invite_code || "-";
  document.getElementById("myInviteLink").textContent = buildInviteLink(user.invite_code || "");

  const { data: txs } = await sb
    .from("transactions")
    .select("id, user_phone, type, amount, give_amount, sender_phone, receiver_phone, status, created_at")
    .eq("user_phone", user.phone)
    .order("created_at", { ascending: false })
    .limit(50);

  const deposits = (txs || []).filter((t) => t.type === "deposit");
  const withdraws = (txs || []).filter((t) => t.type === "withdraw");

  const depContainer = document.getElementById("depositList");
  if (deposits.length === 0) {
    depContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No deposit requests submitted yet.</p>`;
  } else {
    depContainer.innerHTML = deposits
      .map(
        (d) => `
      <div class="list-item">
        <div><strong>Amount:</strong> ${Number(d.amount).toFixed(2)} ETB (Give: ${Number(d.give_amount || 0).toFixed(2)} ETB)</div>
        <div class="sub" style="margin:4px 0;">From Telebirr: ${d.sender_phone || "-"} · Status: <strong>${d.status}</strong></div>
      </div>
    `
      )
      .join("");
  }

  const withContainer = document.getElementById("withdrawList");
  if (withdraws.length === 0) {
    withContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No withdrawal requests submitted yet.</p>`;
  } else {
    withContainer.innerHTML = withdraws
      .map(
        (w) => `
      <div class="list-item">
        <div><strong>Withdraw:</strong> ${Number(w.amount).toFixed(2)} ETB</div>
        <div class="sub" style="margin:4px 0;">To Telebirr: ${w.receiver_phone || "-"} · Status: <strong>${w.status}</strong></div>
      </div>
    `
      )
      .join("");
  }

  showView("dashboardView");
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function submitDeposit() {
  try {
    if (!sb) {
      return showAlert("Supabase SDK አልተጫነም!", "error");
    }

    const amount = Number(document.getElementById("depAmount").value);
    const senderPhone = document.getElementById("depTelebirrPhone").value.trim();
    const fileInput = document.getElementById("depImage");
    const file = fileInput && fileInput.files ? fileInput.files[0] : null;

    if (amount < MIN_DEPOSIT || amount > MAX_DEPOSIT || amount % DEPOSIT_STEP !== 0) {
      return showAlert("Please select a valid deposit amount (500 - 10,000 ETB).", "error");
    }
    if (!isValidEthPhone(senderPhone)) {
      return showAlert("Enter a valid Telebirr phone number (09********).", "error");
    }
    if (!file) {
      return showAlert("Please upload your Telebirr transaction screenshot.", "error");
    }

    showAlert("Submitting deposit request...", "success");
    const receiptBase64 = await readFileAsBase64(file);
    const giveAmount = getGiveAmount(amount);

    const { error } = await sb.from("transactions").insert([
      {
        user_phone: currentUserPhone,
        user_email: `${currentUserPhone}@ebtbenefits.local`,
        type: "deposit",
        amount,
        give_amount: giveAmount,
        payment_method: "Telebirr",
        receiver_phone: ADMIN_TELEBIRR_PHONE,
        sender_phone: senderPhone,
        status: "Pending",
        receipt_image: receiptBase64,
      },
    ]);

    if (error) {
      return showAlert("Deposit error: " + error.message, "error");
    }

    document.getElementById("depTelebirrPhone").value = "";
    fileInput.value = "";
    toggleBox("depositBox");
    await renderDashboard();
    showAlert("Deposit request submitted. Waiting for admin approval.", "success");
  } catch (err) {
    showAlert("Error: " + err.message, "error");
  }
      }

async function submitWithdraw() {
  try {
    if (!sb) {
      return showAlert("Supabase SDK አልተጫነም!", "error");
    }

    const amount = Number(document.getElementById("withAmount").value);
    const receiverPhone = document.getElementById("withTelebirrPhone").value.trim();

    if (isNaN(amount) || amount < MIN_WITHDRAWAL) {
      return showAlert(`Minimum withdrawal amount is ${MIN_WITHDRAWAL} ETB.`, "error");
    }
    if (!isValidEthPhone(receiverPhone)) {
      return showAlert("Enter a valid Telebirr number to receive payment (09********).", "error");
    }

    const { data: user, error: uErr } = await sb
      .from("users")
      .select("*")
      .eq("phone", currentUserPhone)
      .single();

    if (uErr || !user) {
      return showAlert("User not found.", "error");
    }

    if (Number(user.invite_count || 0) < MIN_INVITES_FOR_WITHDRAWAL) {
      return showAlert(
        `You need at least ${MIN_INVITES_FOR_WITHDRAWAL} approved invites to withdraw.`,
        "error"
      );
    }

    const rewardBal = Number(user.reward_balance || 0);
    if (amount > rewardBal) {
      return showAlert("Insufficient Reward Balance.", "error");
    }

    const newRewardBal = Number((rewardBal - amount).toFixed(2));
    const { error: updErr } = await sb
      .from("users")
      .update({ reward_balance: newRewardBal })
      .eq("phone", user.phone);

    if (updErr) {
      return showAlert("Error updating balance: " + updErr.message, "error");
    }

    const { error: txErr } = await sb.from("transactions").insert([
      {
        user_phone: user.phone,
        user_email: `${user.phone}@ebtbenefits.local`,
        type: "withdraw",
        amount,
        give_amount: 0,
        payment_method: "Telebirr",
        receiver_phone: receiverPhone,
        sender_phone: ADMIN_TELEBIRR_PHONE,
        status: "Pending",
      },
    ]);

    if (txErr) {
      return showAlert("Withdrawal error: " + txErr.message, "error");
    }

    document.getElementById("withAmount").value = "";
    document.getElementById("withTelebirrPhone").value = "";
    toggleBox("withdrawBox");
    await renderDashboard();
    showAlert("Withdrawal request submitted successfully.", "success");
  } catch (err) {
    showAlert("Error: " + err.message, "error");
  }
}

function copyInvite() {
  const code = document.getElementById("myInviteCode").textContent;
  navigator.clipboard.writeText(code);
  showAlert("Invitation code copied!", "success");
}

function copyInviteLink() {
  const link = document.getElementById("myInviteLink").textContent;
  navigator.clipboard.writeText(link);
  showAlert("Invitation link copied!", "success");
}

async function renderAdmin() {
  try {
    if (!sb) {
      return showAlert("Supabase SDK አልተጫነም!", "error");
    }

    const { data: users, error: uErr } = await sb
      .from("users")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (uErr) {
      return showAlert("Admin load error: " + uErr.message, "error");
    }

    const { data: txs, error: tErr } = await sb
      .from("transactions")
      .select("id, user_phone, type, amount, give_amount, sender_phone, receiver_phone, status, created_at")
      .order("created_at", { ascending: false })
      .limit(100);

    if (tErr) {
      return showAlert("Transactions load error: " + tErr.message, "error");
    }

    const usersList = document.getElementById("adminUsersList");
    if (!users || users.length === 0) {
      usersList.innerHTML = `<p class="sub">No registered users yet.</p>`;
    } else {
      usersList.innerHTML = users
        .map(
          (u) => `
        <div class="list-item">
          <div><strong>Phone:</strong> ${u.phone} | <strong>Status:</strong> ${u.status}</div>
          <div><strong>Reward Bal:</strong> ${Number(u.reward_balance || 0).toFixed(2)} ETB | <strong>Deposit Base:</strong> ${Number(u.approved_deposit_base || 0).toFixed(2)} ETB | <strong>Given:</strong> ${Number(u.total_given || 0).toFixed(2)} ETB</div>
          <div class="sub" style="margin:4px 0;">Code: ${u.invite_code || "-"} | Approved Invites: ${u.invite_count || 0} | Invited By: ${u.invited_by || "-"} | Ref Earned: ${Number(u.referral_earnings || 0).toFixed(2)} ETB</div>
          <div class="row-btns">
            <button class="btn btn-gold" onclick="adminAddReward('${u.phone}', 100)">+100 Reward</button>
            <button class="btn btn-primary" onclick="adminSetReward('${u.phone}')">Set Reward Bal</button>
            <button class="btn btn-danger" onclick="adminToggleStatus('${u.phone}', '${u.status}')">${u.status === "Active" ? "Suspend" : "Activate"}</button>
            <button class="btn btn-danger" onclick="adminDeleteUser('${u.phone}')">Delete User</button>
          </div>
        </div>
      `
        )
        .join("");
    }

    const deposits = (txs || []).filter((t) => t.type === "deposit");
    const withdraws = (txs || []).filter((t) => t.type === "withdraw");

    const depList = document.getElementById("adminDepositsList");
    if (deposits.length === 0) {
      depList.innerHTML = `<p class="sub">No deposit requests.</p>`;
    } else {
      depList.innerHTML = deposits
        .map(
          (d) => `
        <div class="list-item">
          <div><strong>User:</strong> ${d.user_phone} | <strong>Amount:</strong> ${Number(d.amount).toFixed(2)} ETB (Give: ${Number(d.give_amount || 0).toFixed(2)} ETB)</div>
          <div class="sub" style="margin:4px 0;">Sender Telebirr: ${d.sender_phone || "-"} | Status: <strong>${d.status}</strong></div>
          <div class="row-btns">
            <button class="btn btn-primary" onclick="adminViewReceipt('${d.id}')">View Receipt</button>
            ${
              d.status === "Pending"
                ? `<button class="btn btn-gold" onclick="adminApproveDeposit('${d.id}')">Approve</button>
                   <button class="btn btn-danger" onclick="adminRejectDeposit('${d.id}')">Reject</button>`
                : ""
            }
          </div>
          <div id="receiptBox_${d.id}" style="margin-top:8px;"></div>
        </div>
      `
        )
        .join("");
    }

    const withList = document.getElementById("adminWithdrawsList");
    if (withdraws.length === 0) {
      withList.innerHTML = `<p class="sub">No withdrawal requests.</p>`;
    } else {
      withList.innerHTML = withdraws
        .map(
          (w) => `
        <div class="list-item">
          <div><strong>User:</strong> ${w.user_phone} | <strong>Amount:</strong> ${Number(w.amount).toFixed(2)} ETB</div>
          <div class="sub" style="margin:4px 0;">Receive Telebirr: ${w.receiver_phone || "-"} | Status: <strong>${w.status}</strong></div>
          ${
            w.status === "Pending"
              ? `<div class="row-btns">
                  <button class="btn btn-gold" onclick="adminApproveWithdraw('${w.id}')">Mark Paid</button>
                  <button class="btn btn-danger" onclick="adminRejectWithdraw('${w.id}')">Reject & Refund</button>
                </div>`
              : ""
          }
        </div>
      `
        )
        .join("");
    }

    showView("adminView");
  } catch (err) {
    showAlert("Admin error: " + err.message, "error");
  }
}

async function adminViewReceipt(txId) {
  const box = document.getElementById(`receiptBox_${txId}`);
  if (!box) return;
  if (box.innerHTML.trim() !== "") {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<span class="sub">Loading receipt...</span>`;
  const { data, error } = await sb
    .from("transactions")
    .select("receipt_image")
    .eq("id", txId)
    .single();

  if (error || !data || !data.receipt_image) {
    box.innerHTML = `<span class="sub">No receipt image found.</span>`;
    return;
  }
  box.innerHTML = `<img src="${data.receipt_image}" alt="Receipt" style="max-width:240px;border-radius:8px;display:block;margin-top:4px;" />`;
}

async function adminAddReward(phone, addAmount) {
  const { data: user } = await sb.from("users").select("*").eq("phone", phone).single();
  if (!user) return;
  const newBal = Number((Number(user.reward_balance || 0) + addAmount).toFixed(2));
  await sb.from("users").update({ reward_balance: newBal }).eq("phone", phone);
  await renderAdmin();
  showAlert(`Added ${addAmount} ETB reward to ${phone}.`, "success");
}

async function adminSetReward(phone) {
  const val = prompt("Enter new Reward Balance (ETB):");
  if (val === null) return;
  const num = Number(val);
  if (isNaN(num) || num < 0) return showAlert("Invalid amount.", "error");
  await sb.from("users").update({ reward_balance: Number(num.toFixed(2)) }).eq("phone", phone);
  await renderAdmin();
  showAlert(`Reward balance updated for ${phone}.`, "success");
}

async function adminToggleStatus(phone, currentStatus) {
  const nextStatus = currentStatus === "Active" ? "Suspended" : "Active";
  await sb.from("users").update({ status: nextStatus }).eq("phone", phone);
  await renderAdmin();
  showAlert(`User ${phone} is now ${nextStatus}.`, "success");
}

async function adminDeleteUser(phone) {
  if (!confirm(`Delete user ${phone}?`)) return;
  await sb.from("users").delete().eq("phone", phone);
  await renderAdmin();
  showAlert(`User ${phone} deleted.`, "success");
}

async function adminApproveDeposit(txId) {
  const { data: tx } = await sb.from("transactions").select("*").eq("id", txId).single();
  if (!tx || tx.status !== "Pending") return;

  const { data: user } = await sb.from("users").select("*").eq("phone", tx.user_phone).single();
  if (!user) return;

  const giveAmt = Number(tx.give_amount || getGiveAmount(tx.amount));
  const newDepositBase = Number((Number(user.approved_deposit_base || 0) + Number(tx.amount)).toFixed(2));
  const newTotalGiven = Number((Number(user.total_given || 0) + giveAmt).toFixed(2));
  const newRewardBalance = Number((Number(user.reward_balance || 0) + giveAmt).toFixed(2));
  const lastTime = user.last_reward_time || Date.now();

  const userUpdates = {
    approved_deposit_base: newDepositBase,
    total_given: newTotalGiven,
    reward_balance: newRewardBalance,
    last_reward_time: lastTime,
  };

  if (!user.referral_bonus_paid && user.invited_by && user.invited_by !== "-") {
    const { data: inviter } = await sb
      .from("users")
      .select("*")
      .eq("invite_code", user.invited_by)
      .maybeSingle();

    if (inviter) {
      await sb
        .from("users")
        .update({
          invite_count: Number(inviter.invite_count || 0) + 1,
          referral_earnings: Number((Number(inviter.referral_earnings || 0) + REFERRAL_BONUS).toFixed(2)),
          reward_balance: Number((Number(inviter.reward_balance || 0) + REFERRAL_BONUS).toFixed(2)),
        })
        .eq("phone", inviter.phone);
    }
    userUpdates.referral_bonus_paid = true;
  }

  await sb.from("users").update(userUpdates).eq("phone", user.phone);
  await sb.from("transactions").update({ status: "Approved" }).eq("id", txId);

  await renderAdmin();
  showAlert(`Deposit approved! +${giveAmt.toFixed(2)} ETB added to Reward Balance.`, "success");
}

async function adminRejectDeposit(txId) {
  await sb.from("transactions").update({ status: "Rejected" }).eq("id", txId);
  await renderAdmin();
  showAlert("Deposit rejected.", "success");
}

async function adminApproveWithdraw(txId) {
  await sb.from("transactions").update({ status: "Paid" }).eq("id", txId);
  await renderAdmin();
  showAlert("Withdrawal marked as Paid.", "success");
}

async function adminRejectWithdraw(txId) {
  const { data: tx } = await sb.from("transactions").select("*").eq("id", txId).single();
  if (!tx || tx.status !== "Pending") return;

  const { data: user } = await sb.from("users").select("*").eq("phone", tx.user_phone).single();
  if (user) {
    const refunded = Number((Number(user.reward_balance || 0) + Number(tx.amount)).toFixed(2));
    await sb.from("users").update({ reward_balance: refunded }).eq("phone", user.phone);
  }

  await sb.from("transactions").update({ status: "Rejected" }).eq("id", txId);
  await renderAdmin();
  showAlert("Withdrawal rejected and refunded.", "success");
}

window.addEventListener("DOMContentLoaded", async () => {
  applyInviteFromUrl();
  if (currentUserPhone === "ADMIN") {
    await renderAdmin();
  } else if (currentUserPhone) {
    await renderDashboard();
  }
});


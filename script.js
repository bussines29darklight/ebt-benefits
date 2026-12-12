const SUPABASE_URL = "https://ehnxpzmptqigvyfuzhae.supabase.co";
const SUPABASE_KEY = "sb_publishable_0vT6SNxxdzEHBYcbPMZIvw_7xLxnqAM";
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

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
  if (!box) return;
  box.textContent = text;
  box.className = `msg ${type}`;
  setTimeout(() => {
    box.className = "msg";
  }, 5000);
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
  const givenBase = Number(user.total_given || 0);
  if (givenBase <= 0) return user;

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
    const dailyReward = Number((givenBase * DAILY_REWARD_RATE).toFixed(2));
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
      return showAlert("Supabase SDK አልተጫነም! index.html ውስጥ supabase-js@2 መኖሩን ያረጋግጡ።", "error");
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
  const dailyReward = Number((totalGiven * DAILY_REWARD_RATE).toFixed(2));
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
    .select("*")
    .eq("user_phone", user.phone)
    .order("created_at", { ascending: false });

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
        ${d.receipt_image ? `<img src="${d.receipt_image}" alt="Receipt" style="max-width:160px;border-radius:8px;margin-top:6px;" />` : ""}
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
      return showAlert(`You need at least ${MIN_INVITES_FOR_WITHDRAWAL} approved invites to withdraw.`, "error");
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
    const { data: users, error: uErr } = await sb
      .from("users")
      .select("*")
      .order("created_at", { ascending: false });

    if (uErr) {
      return showAlert("Admin load error: " + uErr.message, "error");
    }

    const { data: txs, error: tErr } = await sb
      .from("transactions")
      .select("*")
      .order("created_at", { ascending: false });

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
          ${d.receipt_image ? `<img src="${d.receipt_image}" alt="Receipt" style="max-width:200px;border-radius:8px;margin:6px 0;display:block;" />` : ""}
          ${
            d.status === "Pending"
              ? `<div class="row-btns">
                  <button class="btn btn-gold" onclick="adminApproveDeposit('${d.id}')">Approve</button>
                  <button class="btn btn-danger" onclick="adminRejectDeposit('${d.id}')">Reject</button>
                </div>`
              : ""
          }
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
  if (isNaN(num) || num < 0) return showAlert("Invalid amo= img.width > maxWidth ? maxWidth / img.width : 1;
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

async function submitDeposit() {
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
  if (!phone) return showAlert("Please login first.", "error");

  const saveRecord = async (imageData = "") => {
    const { error } = await sb.from("transactions").insert([
      {
        user_phone: phone,
        user_email: `${phone}@ebtbenefits.local`,
        type: "deposit",
        amount,
        give_amount: getGiveAmount(amount),
        payment_method: "Telebirr",
        receiver_phone: ADMIN_TELEBIRR_PHONE,
        sender_phone: telebirrPhone,
        status: "Pending",
        receipt_image: imageData,
      },
    ]);

    if (error) {
      return showAlert("Failed to send deposit: " + error.message, "error");
    }

    document.getElementById("depTelebirrPhone").value = "";
    fileInput.value = "";
    document.getElementById("depositBox").classList.add("hidden");
    await renderDashboard();
    showAlert(`Telebirr deposit request sent to ${ADMIN_TELEBIRR_PHONE}.`, "success");
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    resizeImageFile(fileInput.files[0], saveRecord);
  } else {
    await saveRecord("");
  }
}

async function submitWithdraw() {
  const phone = localStorage.getItem("activeUser");
  const { data: user } = await sb.from("users").select("*").eq("phone", phone).maybeSingle();
  if (!user) return;

  const approvedInvites = Number(user.invite_count || 0);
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

  const rewardBal = Number(user.reward_balance || 0);
  if (rewardBal < amount) {
    return showAlert("Insufficient reward balance. Withdrawals can only be made from reward balance.", "error");
  }

  const newReward = Number((rewardBal - amount).toFixed(2));
  await sb.from("users").update({ reward_balance: newReward }).eq("phone", phone);

  await sb.from("transactions").insert([
    {
      user_phone: phone,
      user_email: `${phone}@ebtbenefits.local`,
      type: "withdrawal",
      amount,
      payment_method: "Telebirr",
      sender_phone: telebirrPhone,
      status: "Pending",
    },
  ]);

  document.getElementById("withAmount").value = "";
  document.getElementById("withTelebirrPhone").value = "";
  document.getElementById("withdrawBox").classList.add("hidden");
  await renderDashboard();
  showAlert("Reward withdrawal request submitted (Pending Admin review).", "success");
}

async function renderAdmin() {
  showView("adminView");

  const { data: usersList } = await sb.from("users").select("*").order("created_at", { ascending: false });
  const { data: txList } = await sb.from("transactions").select("*").order("created_at", { ascending: false });

  const users = usersList || [];
  const allTx = txList || [];

  const usersContainer = document.getElementById("adminUsersList");
  if (users.length === 0) {
    usersContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No registered users yet.</p>`;
  } else {
    usersContainer.innerHTML = users
      .map((u) => {
        const nextStatus = u.status === "Suspended" ? "Active" : "Suspended";
        return `
          <div class="req-item">
            <div><strong>Phone:</strong> ${u.phone} | <strong>Status:</strong> ${u.status || "Active"}</div>
            <div><strong>Reward Bal:</strong> ${Number(u.reward_balance || 0).toFixed(2)} ETB | <strong>Deposit Base:</strong> ${Number(u.approved_deposit_base || 0).toFixed(2)} ETB | <strong>Given:</strong> ${Number(u.total_given || 0).toFixed(2)} ETB</div>
            <div style="color:#9ca3af;font-size:0.8rem;">Code: ${u.invite_code || "-"} | Approved Invites: ${Number(u.invite_count || 0)} | Invited By: ${u.invited_by || "-"} | Ref Earned: ${Number(u.referral_earnings || 0).toFixed(2)} ETB</div>
            <div class="row-btns">
              <button class="btn btn-sm btn-gold" onclick="adminAddReward('${u.phone}', 100)">+100 Reward</button>
              <button class="btn btn-sm btn-primary" onclick="adminSetReward('${u.phone}')">Set Reward Bal</button>
              <button class="btn btn-sm ${u.status === "Suspended" ? "btn-green" : "btn-red"}" onclick="adminToggleStatus('${u.phone}', '${nextStatus}')">
                ${u.status === "Suspended" ? "Activate" : "Suspend"}
              </button>
              <button class="btn btn-sm btn-red" onclick="adminDeleteUser('${u.phone}')">Delete User</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  const allDeposits = allTx.filter((t) => t.type === "deposit");
  const depositsContainer = document.getElementById("adminDepositsList");
  if (allDeposits.length === 0) {
    depositsContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No Telebirr deposit requests yet.</p>`;
  } else {
    depositsContainer.innerHTML = allDeposits
      .map(
        (d) => `
          <div class="req-item">
            <div><strong>User:</strong> ${d.user_phone} — <strong>${Number(d.amount).toFixed(2)} ETB</strong> (Give: ${getGiveAmount(d.amount).toFixed(2)} ETB) (${d.status})</div>
            <div style="color:#9ca3af;font-size:0.85rem;">To: ${d.receiver_phone || ADMIN_TELEBIRR_PHONE} | From Telebirr: ${d.sender_phone || "-"}</div>
            <div style="color:#9ca3af;font-size:0.8rem;">${new Date(d.created_at).toLocaleString()}</div>
            ${d.receipt_image ? `<img src="${d.receipt_image}" alt="Telebirr receipt" />` : ""}
            ${
              d.status === "Pending"
                ? `
                  <div class="row-btns">
                    <button class="btn btn-sm btn-green" onclick="adminReviewDeposit('${d.user_phone}', '${d.id}', 'Approved')">Approve</button>
                    <button class="btn btn-sm btn-red" onclick="adminReviewDeposit('${d.user_phone}', '${d.id}', 'Rejected')">Reject</button>
                  </div>
                `
                : ""
            }
          </div>
        `
      )
      .join("");
  }

  const allWithdraws = allTx.filter((t) => t.type === "withdrawal");
  const withdrawsContainer = document.getElementById("adminWithdrawsList");
  if (allWithdraws.length === 0) {
    withdrawsContainer.innerHTML = `<p class="sub" style="margin-bottom:0;">No withdrawal requests yet.</p>`;
  } else {
    withdrawsContainer.innerHTML = allWithdraws
      .map(
        (w) => `
          <div class="req-item">
            <div><strong>User:</strong> ${w.user_phone} — <strong>${Number(w.amount).toFixed(2)} ETB</strong> (${w.status})</div>
            <div style="color:#9ca3af;font-size:0.85rem;">From Reward Bal | Telebirr: ${w.sender_phone || "-"}</div>
            <div style="color:#9ca3af;font-size:0.8rem;">${new Date(w.created_at).toLocaleString()}</div>
            ${
              w.status === "Pending"
                ? `
                  <div class="row-btns">
                    <button class="btn btn-sm btn-green" onclick="adminReviewWithdraw('${w.user_phone}', '${w.id}', 'Approved')">Approve</button>
                    <button class="btn btn-sm btn-red" onclick="adminReviewWithdraw('${w.user_phone}', '${w.id}', 'Rejected')">Reject & Refund</button>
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

async function adminDeleteUser(phone) {
  if (!confirm(`Are you sure you want to delete user ${phone}?`)) return;
  await sb.from("transactions").delete().eq("user_phone", phone);
  await sb.from("users").delete().eq("phone", phone);
  if (localStorage.getItem("activeUser") === phone) localStorage.removeItem("activeUser");
  await renderAdmin();
  showAlert(`User ${phone} deleted.`, "success");
}

async function adminAddReward(phone, addAmount) {
  const { data: u } = await sb.from("users").select("reward_balance").eq("phone", phone).maybeSingle();
  if (!u) return;
  const updated = Number((Number(u.reward_balance || 0) + addAmount).toFixed(2));
  await sb.from("users").update({ reward_balance: updated }).eq("phone", phone);
  await renderAdmin();
  showAlert(`Added ${addAmount} ETB to ${phone}'s reward balance.`, "success");
}

async function adminSetReward(phone) {
  const { data: u } = await sb.from("users").select("reward_balance").eq("phone", phone).maybeSingle();
  if (!u) return;
  const val = prompt(`Enter new reward balance (ETB) for ${phone}:`, u.rbirrPhone = document.getElementById("depTelebirrPhone").value.trim();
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

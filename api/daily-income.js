export default async function handler(req, res) {
  const DB_URL =
    process.env.FIREBASE_DB_URL ||
    'https://dairymilk-8e89e-default-rtdb.asia-southeast1.firebasedatabase.app';

  // Optional security check for Cron Job
  if (
    process.env.CRON_SECRET &&
    req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // 1. Firebase se sabhi users aur userPlans fetch karein
    const [usersRes, plansRes] = await Promise.all([
      fetch(`${DB_URL}/users.json`),
      fetch(`${DB_URL}/userPlans.json`)
    ]);

    const usersData = await usersRes.json();
    const allPlansData = await plansRes.json();

    if (!usersData || !allPlansData) {
      return res.status(200).json({ message: 'No users or plans found.' });
    }

    const usersList = Array.isArray(usersData) ? usersData : Object.values(usersData);
    const updates = {};
    let creditedUsers = 0;
    let totalAmountPaid = 0;
    const now = Date.now();

    // 2. Har user ke active plans check karein
    usersList.forEach((user, idx) => {
      if (!user || !user.id || user.blocked) return;
      const userPlans = allPlansData[user.id];
      if (!userPlans) return;

      let addAmount = 0;

      Object.entries(userPlans).forEach(([planKey, p]) => {
        if (!p || (p.status || 'Active') !== 'Active') return;

        const maxDays = Number(p.days || 1);
        const creditedDays = Number(p.creditedDays || 0);

        if (creditedDays >= maxDays) {
          updates[`userPlans/${user.id}/${planKey}/status`] = 'Completed';
          return;
        }

        const dailyAmt = Number(p.daily || 0);
        if (dailyAmt <= 0) return;

        addAmount += dailyAmt;
        const newCreditedDays = creditedDays + 1;

        updates[`userPlans/${user.id}/${planKey}/creditedDays`] = newCreditedDays;
        updates[`userPlans/${user.id}/${planKey}/lastCreditedAt`] = now;

        if (newCreditedDays >= maxDays) {
          updates[`userPlans/${user.id}/${planKey}/status`] = 'Completed';
        }
      });

      // 3. Sirf totalIncome (Plan Income) update karein, activeBalance nahi
      if (addAmount > 0) {
        const newTotalIncome = Number(user.totalIncome || 0) + addAmount;

        updates[`users/${idx}/totalIncome`] = newTotalIncome;

        creditedUsers++;
        totalAmountPaid += addAmount;
      }
    });

    // 4. Ek hi request mein Firebase update kar dein
    if (Object.keys(updates).length > 0) {
      await fetch(`${DB_URL}/.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
    }

    return res.status(200).json({
      success: true,
      creditedUsers,
      totalAmountPaid,
      time: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

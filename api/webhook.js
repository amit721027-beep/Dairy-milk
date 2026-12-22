import crypto from 'crypto';

function verifySign(params, secretKey) {
  const receivedSign = String(params.sign || '').toLowerCase();
  if (!receivedSign) return false;

  const sortedKeys = Object.keys(params)
    .filter(
      (k) =>
        params[k] !== undefined &&
        params[k] !== null &&
        params[k] !== '' &&
        k !== 'sign' &&
        k !== 'sign_type'
    )
    .sort();
  const str =
    sortedKeys.map((k) => `${k}=${params[k]}`).join('&') + `&key=${secretKey}`;
  const computed = crypto.createHash('md5').update(str).digest('hex').toLowerCase();
  return computed === receivedSign;
}

function parseBody(req) {
  if (typeof req.body === 'string') {
    if (req.body.trim().startsWith('{')) {
      return JSON.parse(req.body);
    }
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return req.body || {};
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).send('Method not allowed');
  }

  const PAY_KEY =
    process.env.WATCHPAY_PAY_KEY || '8979d78b437948f18c14628ff1ad5f41';
  const DB_URL = (
    process.env.FIREBASE_DB_URL ||
    'https://dairymilk-8e89e-default-rtdb.asia-southeast1.firebasedatabase.app'
  ).replace(/\/+$/, '');

  const params = parseBody(req);

  if (!verifySign(params, PAY_KEY)) {
    return res.status(400).send('invalid sign');
  }

  if (String(params.tradeResult) === '1') {
    const orderNo = String(params.mchOrderNo || '');
    const paidAmount = Number(params.amount || params.tradeAmount || 0);

    try {
      const [rechargesRes, usersRes] = await Promise.all([
        fetch(`${DB_URL}/recharges.json`),
        fetch(`${DB_URL}/users.json`),
      ]);

      const rechargesData = await rechargesRes.json();
      const usersData = await usersRes.json();

      const rechargesList = Array.isArray(rechargesData)
        ? rechargesData
        : Object.values(rechargesData || {});
      const usersList = Array.isArray(usersData)
        ? usersData
        : Object.values(usersData || {});

      const rcIndex = rechargesList.findIndex(
        (r) => r && String(r.orderId) === orderNo
      );

      let userId = null;
      let creditAmount = paidAmount;

      if (rcIndex >= 0) {
        const rc = rechargesList[rcIndex];
        if (rc.status === 'Completed' || rc.status === 'Success') {
          return res.status(200).send('success');
        }
        creditAmount = creditAmount || Number(rc.amount || 0);
        const match = String(rc.user || '').match(/^([A-Z0-9]+)/i);
        if (match) userId = match[1];
        rechargesList[rcIndex] = {
          ...rc,
          status: 'Completed',
          utr: params.orderNo || params.tradeNo || rc.utr || 'WatchPay',
          paidAt: Date.now(),
        };
      } else {
        const parts = orderNo.split('_');
        if (parts.length >= 3) userId = parts[1];
      }

      const userIndex = usersList.findIndex(
        (u) => u && String(u.id) === String(userId)
      );

      const updates = {};
      if (rcIndex >= 0) {
        updates[`recharges/${rcIndex}`] = rechargesList[rcIndex];
      }
      if (userIndex >= 0 && creditAmount > 0) {
        const u = usersList[userIndex];
        updates[`users/${userIndex}/rechargeBalance`] =
          Number(u.rechargeBalance || 0) + creditAmount;
        updates[`users/${userIndex}/totalRecharged`] =
          Number(u.totalRecharged || 0) + creditAmount;
      }

      if (Object.keys(updates).length > 0) {
        await fetch(`${DB_URL}/.json`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates),
        });
      }
    } catch (err) {
      console.error('Webhook DB update error:', err);
      return res.status(500).send('db error');
    }
  }

  return res.status(200).send('success');
}

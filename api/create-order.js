import crypto from 'crypto';

function makeSign(params, secretKey) {
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '' && k !== 'sign' && k !== 'sign_type')
    .sort();
  const str = sortedKeys.map((k) => ${k}=${params[k]}).join('&') + &key=${secretKey};
  return crypto.createHash('md5').update(str).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { amount, userId, orderId } = req.body;
    const WATCHPAY_DOMAIN = process.env.WATCHPAY_DOMAIN || 'https://api.wataiglobal.com';
    const MCH_ID = process.env.WATCHPAY_MCH_ID || '222887002';
    const PAY_KEY = process.env.WATCHPAY_PAY_KEY || '8979d78b437948f18c14628ff1ad5f41';
    const SITE_URL = https://${req.headers.host};

    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);

    const payload = {
      version: '1.0',
      mch_id: MCH_ID,
      notify_url: ${SITE_URL}/api/webhook,
      page_url: ${SITE_URL}/,
      mch_order_no: orderId || MB_${userId}_${Date.now()},
      pay_type: '101',
      trade_amount: Number(amount).toFixed(2),
      order_date: now,
      goods_name: 'Milkberry Recharge',
    };

    payload.sign = makeSign(payload, PAY_KEY);
    payload.sign_type = 'MD5';

    const formBody = new URLSearchParams(payload).toString();
    const apiRes = await fetch(${WATCHPAY_DOMAIN}/pay/web, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });

    const data = await apiRes.json();
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

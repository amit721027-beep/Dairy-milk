import crypto from 'crypto';

function verifySign(params, secretKey) {
  const receivedSign = params.sign;
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '' && k !== 'sign' && k !== 'sign_type')
    .sort();
  const str = sortedKeys.map((k) => ${k}=${params[k]}).join('&') + &key=${secretKey};
  const computed = crypto.createHash('md5').update(str).digest('hex');
  return computed === receivedSign;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).send('Method not allowed');
  }

  const PAY_KEY = process.env.WATCHPAY_PAY_KEY || '8979d78b437948f18c14628ff1ad5f41';
  const params = req.body || {};

  if (!verifySign(params, PAY_KEY)) {
    return res.status(400).send('invalid sign');
  }

  if (String(params.tradeResult) === '1') {
    console.log('Payment Success:', params.mchOrderNo, params.amount);
  }

  return res.status(200).send('success');
}

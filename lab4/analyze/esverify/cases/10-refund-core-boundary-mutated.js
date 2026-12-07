function refundQuote(order, startsAt, now) {
  requires(typeof order === 'object' && order !== null);
  requires(typeof order.state === 'string');
  requires(typeof order.full_refund === 'boolean');
  requires(Number.isInteger(order.paid_cents));
  requires(order.paid_cents >= 1 && order.paid_cents <= 100000000);
  requires(Number.isInteger(startsAt) && Number.isInteger(now));
  requires(startsAt >= 0 && startsAt <= 2100000000000);
  requires(now >= 0 && now <= 2100000000000);
  ensures(result => typeof result === 'object' && result !== null);
  ensures(result => result.allowed === (order.state === 'issued' &&
    (order.full_refund || startsAt - now >= 259200000)));
  ensures(result => !result.allowed || (result.feeCents >= 0 &&
    result.refundCents >= 0 && result.refundCents <= order.paid_cents &&
    result.refundCents + result.feeCents === order.paid_cents));
  ensures(result => !result.allowed || result.percent ===
    (order.full_refund ? 0 : startsAt - now > 604800000 ? 20 : 40));
  ensures(result => !result.allowed || result.feeCents <=
    (order.paid_cents * result.percent + 50) / 100);
  ensures(result => !result.allowed || result.feeCents >
    (order.paid_cents * result.percent + 50) / 100 - 1);

    if (order.state !== 'issued') {
      return { allowed: false, feeCents: 0, refundCents: 0 };
    }
    const until = startsAt - now;
    if (!order.full_refund && until <= 259200000) {
      return { allowed: false, feeCents: 0, refundCents: 0 };
    }
    const percent = order.full_refund ? 0 : until > 604800000 ? 20 : 40;
    const fee = Math.trunc((order.paid_cents * percent + 50) / 100);
    return {
      allowed: true,
      percent,
      feeCents: fee,
      refundCents: order.paid_cents - fee,    };
  }

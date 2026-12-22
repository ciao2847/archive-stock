-- $1 must be an authorized inventory owner. $2 is the Taipei calendar date.
WITH sales AS (
  SELECT o.id, coalesce(nullif(o.stall_payment_method, ''), 'unspecified') AS method,
         round(coalesce(o.discount, 0)::numeric, 2) AS discount,
         coalesce(sum(i.quantity), 0) AS items,
         coalesce(sum(round(i.unit_price::numeric, 2) * i.quantity), 0) AS subtotal
  FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
  WHERE o.owner_id = $1::uuid AND o.notes = '攤位掃碼結帳'
    AND o.payment_status = 'paid' AND o.status IN ('packed', 'shipped')
    AND o.deleted_at IS NULL
    AND o.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Taipei')
    AND o.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Taipei')
  GROUP BY o.id
), payments AS (
  SELECT method, sum(subtotal - discount) AS revenue, count(*) AS orders,
         sum(items) AS items, sum(discount) AS discount
  FROM sales GROUP BY method
)
SELECT jsonb_build_object(
  'date', $2::date, 'revenue', coalesce(sum(revenue), 0),
  'orderCount', coalesce(sum(orders), 0), 'itemCount', coalesce(sum(items), 0),
  'discount', coalesce(sum(discount), 0),
  'payments', coalesce(jsonb_object_agg(method,
    jsonb_build_object('revenue', revenue, 'orderCount', orders)), '{}'::jsonb)
) AS summary FROM payments

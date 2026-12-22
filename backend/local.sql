-- Only for a new, isolated development database.
CREATE ROLE stock_reader LOGIN PASSWORD :'reader_password';
CREATE TABLE orders (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL, notes text, payment_status text,
 status text, deleted_at timestamptz, created_at timestamptz NOT NULL,
 discount numeric, stall_payment_method text
);
CREATE TABLE order_items (
 order_id uuid REFERENCES orders(id), quantity integer, unit_price numeric
);
GRANT SELECT ON orders, order_items TO stock_reader;
INSERT INTO orders VALUES (
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',
 '攤位掃碼結帳','paid','packed',NULL,now(),5,'cash'
);
INSERT INTO order_items VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',2,100);

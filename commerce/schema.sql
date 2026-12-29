CREATE TABLE IF NOT EXISTS product (
 id INTEGER PRIMARY KEY CHECK(id=1), capacity INTEGER NOT NULL DEFAULT 0 CHECK(capacity>=0),
 unit_cost INTEGER CHECK(unit_cost>=0), version INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO product(id) VALUES (1);
CREATE TABLE IF NOT EXISTS parcels (
 qty INTEGER PRIMARY KEY CHECK(qty BETWEEN 1 AND 12),
 length REAL NOT NULL CHECK(length>0),width REAL NOT NULL CHECK(width>0),
 height REAL NOT NULL CHECK(height>0),weight REAL NOT NULL CHECK(weight>0)
);
CREATE TABLE IF NOT EXISTS origin (id INTEGER PRIMARY KEY CHECK(id=1),address TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 12), email TEXT NOT NULL,
 payment_ref TEXT UNIQUE, amount INTEGER NOT NULL CHECK(amount>=0), shipping INTEGER NOT NULL CHECK(shipping>=0),
 status TEXT NOT NULL CHECK(status IN ('reserved','paid','packed','shipped','cancelled','refunded')),
 tracking TEXT, ship_to TEXT NOT NULL,
 test INTEGER NOT NULL CHECK(test IN(0,1)), CHECK(test=1 OR payment_ref IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS orders_by_mode ON orders(test,created);
CREATE TRIGGER IF NOT EXISTS limit_orders BEFORE INSERT ON orders
WHEN NEW.test=0 AND NEW.status NOT IN ('cancelled','refunded') AND NEW.qty+
 (SELECT coalesce(sum(qty),0) FROM orders WHERE test=0 AND status NOT IN ('cancelled','refunded')) >
 (SELECT capacity FROM product WHERE id=1)
BEGIN SELECT RAISE(ABORT,'Batch full'); END;
CREATE TRIGGER IF NOT EXISTS limit_capacity BEFORE UPDATE ON product
WHEN NEW.capacity < (SELECT coalesce(sum(qty),0) FROM orders WHERE test=0 AND status NOT IN ('cancelled','refunded'))
BEGIN SELECT RAISE(ABORT,'Capacity below commitments'); END;

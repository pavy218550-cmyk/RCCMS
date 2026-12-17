-- 17a: recycle bin (ធុងសំរាម). Every delete keeps a full copy of the removed rows here (src/lib/trash.js).
-- Anyone can ask for a deleted item back; only the Super Admin restores (or refuses) it.
-- Personal fields inside the copy stay encrypted (lib/fieldcrypt.js); document files stay vault-encrypted.
CREATE TABLE recycle_bin (
  id               VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  table_name       VARCHAR2(60) NOT NULL,
  record_id        VARCHAR2(64),
  label            NVARCHAR2(300) NOT NULL,
  snapshot         CLOB NOT NULL,
  bytes            NUMBER(12) DEFAULT 0 NOT NULL,
  deleted_by       VARCHAR2(32),
  deleted_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  delete_reason    NVARCHAR2(500),
  status           VARCHAR2(10) DEFAULT 'DELETED' NOT NULL
                   CONSTRAINT ck_bin_status CHECK (status IN ('DELETED','REQUESTED','RESTORED','REFUSED')),
  requested_by     VARCHAR2(32),
  requested_at     TIMESTAMP WITH TIME ZONE,
  request_reason   NVARCHAR2(500),
  decided_by       VARCHAR2(32),
  decided_at       TIMESTAMP WITH TIME ZONE,
  decision_note    NVARCHAR2(500)
);
CREATE INDEX ix_bin_status ON recycle_bin(status, deleted_at);
CREATE INDEX ix_bin_deleter ON recycle_bin(deleted_by);

-- 17b: employees chatting with the Telegram bot. An employee links their Telegram account from "My page"
-- with a one-time code (only its SHA-256 is stored, valid 15 minutes).
CREATE TABLE telegram_links (
  employee_id  VARCHAR2(32) PRIMARY KEY REFERENCES employees(id),
  chat_id      VARCHAR2(30) NOT NULL CONSTRAINT uq_tg_chat UNIQUE,
  tg_username  VARCHAR2(80),
  linked_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE TABLE telegram_link_codes (
  code_hash    VARCHAR2(64) PRIMARY KEY,
  employee_id  VARCHAR2(32) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  expires_at   TIMESTAMP WITH TIME ZONE NOT NULL,
  used_at      TIMESTAMP WITH TIME ZONE
);

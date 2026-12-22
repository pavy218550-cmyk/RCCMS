-- 49: reply-to, edit and (soft) delete for portal chat messages.
ALTER TABLE portal_messages ADD (
  reply_to_id VARCHAR2(32) REFERENCES portal_messages(id) ON DELETE SET NULL,
  edited_at   TIMESTAMP WITH TIME ZONE,
  deleted_at  TIMESTAMP WITH TIME ZONE
);

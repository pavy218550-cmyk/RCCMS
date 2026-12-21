-- Portal chat attachments: let a customer or staff member send an image, a file,
-- or a shared location inside a negotiation thread (not only plain text).

-- A message that carries an image / file / location may have no text body.
ALTER TABLE portal_messages MODIFY (body NVARCHAR2(2000) NULL);

ALTER TABLE portal_messages ADD (
  kind         VARCHAR2(16) DEFAULT 'TEXT' NOT NULL,
  attach_token VARCHAR2(64),
  attach_name  NVARCHAR2(260),
  attach_mime  VARCHAR2(120),
  attach_size  NUMBER,
  attach_data  BLOB,
  lat          NUMBER,
  lng          NUMBER
);

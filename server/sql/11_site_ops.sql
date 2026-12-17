-- 11: site operations around crews: daily site diary, work orders for crews, company announcements, safety incidents.
-- Nothing here is ever deleted: work orders end DONE / CANCELLED, incidents end CLOSED, announcements are ARCHIVED.

-- One diary page per crew per day, written by the foreman (headcount is taken from attendance when saved).
CREATE TABLE crew_diaries (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  crew_id       VARCHAR2(32) NOT NULL REFERENCES crews(id),
  work_date     DATE NOT NULL,
  weather       VARCHAR2(12) NOT NULL CONSTRAINT ck_diary_weather CHECK (weather IN ('SUNNY','CLOUDY','RAIN','HEAVY_RAIN')),
  work_done     NVARCHAR2(2000) NOT NULL,
  location      NVARCHAR2(200),
  issues        NVARCHAR2(1000),
  headcount     NUMBER(4),
  created_by    VARCHAR2(32) NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by    VARCHAR2(32),
  updated_at    TIMESTAMP WITH TIME ZONE,
  CONSTRAINT uq_crew_diary UNIQUE (crew_id, work_date)
);

CREATE SEQUENCE seq_wo START WITH 1 NOCACHE;
-- Work given to a crew by a manager; the foreman reports progress.
CREATE TABLE work_orders (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  wo_no         VARCHAR2(20) NOT NULL CONSTRAINT uq_wo_no UNIQUE,
  crew_id       VARCHAR2(32) NOT NULL REFERENCES crews(id),
  project_id    VARCHAR2(32) REFERENCES projects(id),
  title         NVARCHAR2(200) NOT NULL,
  details       NVARCHAR2(2000),
  location      NVARCHAR2(200),
  priority      VARCHAR2(8) DEFAULT 'NORMAL' NOT NULL CONSTRAINT ck_wo_priority CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  start_date    DATE,
  due_date      DATE,
  status        VARCHAR2(12) DEFAULT 'OPEN' NOT NULL CONSTRAINT ck_wo_status CHECK (status IN ('OPEN','IN_PROGRESS','DONE','CANCELLED')),
  progress      NUMBER(3) DEFAULT 0 NOT NULL CONSTRAINT ck_wo_progress CHECK (progress BETWEEN 0 AND 100),
  foreman_note  NVARCHAR2(1000),
  created_by    VARCHAR2(32) NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by    VARCHAR2(32),
  updated_at    TIMESTAMP WITH TIME ZONE,
  done_at       TIMESTAMP WITH TIME ZONE,
  CONSTRAINT ck_wo_dates CHECK (due_date IS NULL OR start_date IS NULL OR due_date >= start_date)
);
CREATE INDEX ix_wo_crew ON work_orders(crew_id, status);

-- Notice board. project_id NULL = everyone; otherwise people on that project (and managers).
CREATE TABLE announcements (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  title         NVARCHAR2(200) NOT NULL,
  body          NVARCHAR2(2000) NOT NULL,
  severity      VARCHAR2(10) DEFAULT 'INFO' NOT NULL CONSTRAINT ck_ann_sev CHECK (severity IN ('INFO','IMPORTANT','URGENT')),
  project_id    VARCHAR2(32) REFERENCES projects(id),
  pinned        CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_ann_pin CHECK (pinned IN ('Y','N')),
  publish_on    DATE DEFAULT TRUNC(SYSDATE) NOT NULL,
  expires_on    DATE,
  status        VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL CONSTRAINT ck_ann_status CHECK (status IN ('ACTIVE','ARCHIVED')),
  created_by    VARCHAR2(32) NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_ann_dates CHECK (expires_on IS NULL OR expires_on >= publish_on)
);

CREATE SEQUENCE seq_incident START WITH 1 NOCACHE;
-- Safety incidents and near misses. Anyone can report; safety managers investigate and close.
CREATE TABLE safety_incidents (
  id              VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  inc_no          VARCHAR2(20) NOT NULL CONSTRAINT uq_inc_no UNIQUE,
  incident_date   DATE NOT NULL,
  incident_time   VARCHAR2(5),
  project_id      VARCHAR2(32) REFERENCES projects(id),
  crew_id         VARCHAR2(32) REFERENCES crews(id),
  inc_type        VARCHAR2(16) NOT NULL CONSTRAINT ck_inc_type CHECK (inc_type IN ('INJURY','NEAR_MISS','EQUIPMENT_DAMAGE','VEHICLE_ACCIDENT','ENVIRONMENT','OTHER')),
  severity        VARCHAR2(10) NOT NULL CONSTRAINT ck_inc_sev CHECK (severity IN ('MINOR','MODERATE','SERIOUS','CRITICAL')),
  location        NVARCHAR2(200),
  description     NVARCHAR2(2000) NOT NULL,
  people_involved NVARCHAR2(500),
  action_taken    NVARCHAR2(1000),
  lost_days       NUMBER(4) DEFAULT 0 NOT NULL CONSTRAINT ck_inc_lost CHECK (lost_days >= 0),
  status          VARCHAR2(14) DEFAULT 'OPEN' NOT NULL CONSTRAINT ck_inc_status CHECK (status IN ('OPEN','INVESTIGATING','CLOSED')),
  reported_by     VARCHAR2(32) NOT NULL,
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  closed_by       VARCHAR2(32),
  closed_at       TIMESTAMP WITH TIME ZONE
);
CREATE INDEX ix_inc_date ON safety_incidents(incident_date);

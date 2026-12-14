CREATE TABLE kg_bid_rounds (
 id VARCHAR(36) PRIMARY KEY, slot TINYINT NOT NULL, item_id VARCHAR(36) NOT NULL,
 start_price BIGINT NOT NULL, step INT NOT NULL, win_points INT NOT NULL,
 starts_at DATETIME(3) NOT NULL, ends_at DATETIME(3) NOT NULL,
 status ENUM('live','ended') NOT NULL DEFAULT 'live',
 winner_member_id CHAR(36), win_price BIGINT, INDEX(slot,status)
) ENGINE=InnoDB;
CREATE TABLE kg_bid_slots (slot TINYINT PRIMARY KEY, round_id VARCHAR(36)) ENGINE=InnoDB;
INSERT INTO kg_bid_slots(slot) VALUES(0),(1),(2);
CREATE TABLE kg_bids (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, round_id VARCHAR(36) NOT NULL,
 member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, amount BIGINT NOT NULL,
 auto BOOLEAN NOT NULL, created_at DATETIME(3) NOT NULL,
 INDEX(round_id,id), INDEX(member_id,auto,created_at)
) ENGINE=InnoDB;
CREATE TABLE kg_bid_watch (
 round_id VARCHAR(36), member_id CHAR(36), PRIMARY KEY(round_id,member_id)
) ENGINE=InnoDB;
CREATE TABLE kg_bid_proxy (
 round_id VARCHAR(36), member_id CHAR(36), max_amount BIGINT NOT NULL,
 PRIMARY KEY(round_id,member_id), INDEX(round_id,max_amount)
) ENGINE=InnoDB;
CREATE TABLE kg_bid_viewers (
 member_id CHAR(36) PRIMARY KEY, seen_at DATETIME(3) NOT NULL, INDEX(seen_at)
) ENGINE=InnoDB;

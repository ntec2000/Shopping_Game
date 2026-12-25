-- 노래방: 찾는 노래가 없을 때 회원이 유튜브 주소로 더해 달라고 한 곡. 관리자가 확인한 것(ok)만 모두의 목록에 보인다. 여러 번 실행해도 같다.
-- 영상 번호와 가수·곡명만 담는다. 영상·소리·노랫말은 담지 않는다. 신청한 회원이 탈퇴하면 user_id를 비우고, 확인 전 신청은 지운다.
CREATE TABLE IF NOT EXISTS kg_sing_songs (
  video_id   CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  title      VARCHAR(80) NOT NULL,
  singer     VARCHAR(60) NOT NULL,
  co         VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  state      ENUM('wait','ok','no','gone') NOT NULL DEFAULT 'wait',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  checked_at DATETIME(3) NULL,
  PRIMARY KEY (video_id),
  KEY ix_sing_songs_state (state, created_at),
  KEY ix_sing_songs_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

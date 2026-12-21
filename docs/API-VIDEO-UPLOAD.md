# 광고 영상 분할 업로드
관리자 비밀번호와 OTP 로그인 세션 및 X-KG-Admin 헤더를 사용한다. 관리자 외부 차단은 유지한다.
- POST /v1/admin/video-uploads {size} → {id,offset,size}. 최대 100 MiB.
- GET /v1/admin/video-uploads/{id} → 같은 상태. POST 같은 주소에 {offset,data}로 최대 1 MiB의 base64 조각을 보낸다. 불일치 409 시 조회 후 이어 보낸다.
- POST /v1/admin/video-uploads/{id}/finish {} → {file,size}. 기존 videos 등록에서 이 파일을 고른다. 완료 시 ffprobe와 ffmpeg 필요. 비공개 폴더에서 처리하며 24시간 지난 미완성 자료는 다음 시작 때 정리한다.

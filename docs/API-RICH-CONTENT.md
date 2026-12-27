# 꾸민 글
상품은 기존 page 배열에 {t:"rich", paragraphs}를 넣는다. 게시글은 POST /v1/posts {paragraphs} → {id,paragraphs}, GET /v1/posts/{id} → 같은 모양, 작성자 POST /v1/posts/{id}/remove → {deleted:true}. 로그인한 회원 공개 게시글 전용이며 톡의 대화는 보내지 않는다.
paragraphs는 최대 100개다. 각 문단은 {align:left|right|center|justify,kind:p|quote|ul|ol,runs:[{text,bold?,italic?,underline?,size?,color?,highlight?,link?}]}다. 크기는 정수 10~48, 색은 #RRGGBB, 링크는 https만 허용한다. HTML과 미등록 속성은 422다. 화면은 textContent로 표시한다.

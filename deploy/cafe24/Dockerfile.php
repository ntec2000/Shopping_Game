# 쇼핑 서버와 톡 문지기(talk-api)를 돌리는 PHP. 지금 서버와 같은 8.5 (우분투 26.04 LTS의 정식 묶음, 보안 고침 2031년까지)
FROM ubuntu:26.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates tzdata \
    php8.5-fpm php8.5-cli php8.5-mysql php8.5-sqlite3 php8.5-gd php8.5-curl php8.5-mbstring php8.5-xml \
 && rm -rf /var/lib/apt/lists/* && ln -sf /usr/sbin/php-fpm8.5 /usr/local/sbin/php-fpm \
 && rm -f /etc/php/8.5/fpm/pool.d/www.conf && sed -i 's#^error_log = .*#error_log = /proc/self/fd/2#' /etc/php/8.5/fpm/php-fpm.conf && mkdir -p /run/php
CMD ["php-fpm", "-F"]

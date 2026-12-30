<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="html" version="5.0" encoding="UTF-8" indent="yes" />
  <xsl:template match="/">
    <html lang="vi">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title><xsl:value-of select="/rss/channel/title" /> — RSS Feed</title>
        <style>
          body {
            margin: 0;
            font-family: system-ui, -apple-system, sans-serif;
            background: #07070a;
            background-image:
              radial-gradient(circle at 15% 10%, rgba(16, 185, 129, 0.10), transparent 40%),
              radial-gradient(circle at 85% 10%, rgba(251, 191, 36, 0.10), transparent 40%);
            color: #f8fafc;
            line-height: 1.5;
            padding: 2rem 1rem;
          }
          .wrap { max-width: 820px; margin: 0 auto; }
          .head {
            background: #111218;
            border: 1px solid rgba(251, 191, 36, 0.32);
            border-radius: 16px;
            padding: 1.25rem 1.5rem;
            margin-bottom: 1.25rem;
          }
          .badge {
            display: inline-block;
            padding: 0.2rem 0.65rem;
            border-radius: 999px;
            background: rgba(16, 185, 129, 0.16);
            border: 1px solid rgba(16, 185, 129, 0.4);
            color: #34d399;
            font-size: 0.75rem;
            font-weight: 700;
            margin-bottom: 0.5rem;
          }
          h1 { margin: 0 0 0.35rem; font-size: 1.35rem; color: #fde68a; }
          .sub { margin: 0 0 0.85rem; color: #94a3b8; font-size: 0.9rem; }
          .back {
            display: inline-block;
            padding: 0.45rem 0.95rem;
            border-radius: 999px;
            background: rgba(245, 158, 11, 0.18);
            border: 1px solid rgba(251, 191, 36, 0.45);
            color: #fde68a;
            text-decoration: none;
            font-size: 0.82rem;
            font-weight: 700;
          }
          .list { display: grid; gap: 0.75rem; }
          .item {
            background: #111218;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-left: 3px solid #10b981;
            border-radius: 12px;
            padding: 0.95rem 1.15rem;
          }
          .item-title { font-weight: 700; color: #fbbf24; font-family: monospace; font-size: 1rem; }
          .item-desc { margin: 0.35rem 0 0.25rem; color: #cbd5e1; font-size: 0.9rem; }
          .item-date { color: #64748b; font-size: 0.76rem; }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="head">
            <span class="badge">RSS 2.0 FEED</span>
            <h1><xsl:value-of select="/rss/channel/title" /></h1>
            <p class="sub">Copy URL trang này dán vào ứng dụng đọc RSS hoặc bot Discord/Telegram để nhận thông báo code mới tự động.</p>
            <a class="back" href="./">← Quay lại trang chủ BladeCode3Q</a>
          </div>
          <div class="list">
            <xsl:for-each select="/rss/channel/item">
              <div class="item">
                <div class="item-title"><xsl:value-of select="title" /></div>
                <div class="item-desc"><xsl:value-of select="description" /></div>
                <div class="item-date"><xsl:value-of select="pubDate" /></div>
              </div>
            </xsl:for-each>
          </div>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>

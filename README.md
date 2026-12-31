# ShareRoom — Özel Ekran Paylaşımı & Sohbet

**ShareRoom**, tamamen tarayıcı üzerinde çalışan (sunucusuz), **GitHub Pages** ile ücretsiz ve anında yayınlanabilen özel oda tabanlı ekran paylaşımı, sesli görüşme ve anlık mesajlaşma uygulamasıdır.

## Özellikler

- **Özel Odalar & Davet Linki:** Rastgele veya özel oda kodu oluşturun, tek tıkla `?room=KOD` formatında paylaşım linki kopyalayın.
- **İsteğe Bağlı Oda Şifresi:** Odanızı şifre ile koruyarak sadece izin verdiğiniz kişilerin katılmasını sağlayın.
- **Yüksek Kaliteli Ekran Paylaşımı:** `720p 30/60 FPS` ve `1080p 30/60 FPS` seçenekleri, tam ekran ve Resim İçinde Resim (PiP) desteği.
- **Sistem Sesi & Mikrofon:** Paylaşılan sekme/sistem sesini aktarın ve mikrofonla odadaki katılımcılarla konuşun.
- **Anlık Sohbet & Katılımcı Listesi:** Tıklanabilir güvenli link desteğiyle gerçek zamanlı mesajlaşma, oda sahibi ve aktif paylaşımcı göstergeleri.
- **Sıfır Kurulum / Sıfır Build:** Saf HTML, CSS ve JavaScript (WebRTC / PeerJS).

## GitHub Pages Üzerinde Yayınlama

1. GitHub'da yeni bir public repository oluşturun (ör. `shareroom`).
2. Bu klasördeki dosyaları (`index.html`, `styles.css`, `app.js`, `README.md`) depoya gönderin:
   ```bash
   git add .
   git commit -m "İlk sürüm: ShareRoom"
   git branch -M main
   git remote add origin https://github.com/KULLANICI_ADIN/shareroom.git
   git push -u origin main
   ```
3. GitHub deponuzda **Settings → Pages** bölümüne gidin.
4. **Source** olarak `Deploy from a branch`, dal olarak `main` ve klasör olarak `/ (root)` seçip **Save** butonuna tıklayın.
5. 1-2 dakika içinde uygulamanız `https://KULLANICI_ADIN.github.io/shareroom/` adresinde canlıya alınacaktır!

## Yerel Olarak Çalıştırma

Ekran paylaşımı ve mikrofon API'leri güvenli bağlam (`https://` veya `localhost`) gerektirir:

```bash
python -m http.server 8080
```

Ardından tarayıcıdan `http://localhost:8080` adresini açın.

# AOV Skin Atlas

Thư viện tra cứu ID tướng, ID trang phục, ảnh gốc và tag Liên Quân Mobile. Website tĩnh, không cần backend, không theo dõi người dùng.

## Sử dụng

Mở GitHub Pages sau khi bật Settings → Pages → Deploy from a branch → main → /(root). Hoặc clone/tải repo và mở index.html trong trình duyệt hiện đại. Ảnh và tag cần kết nối mạng.

## Cập nhật cấu hình game

Yêu cầu Python 3.9 trở lên (không cần pip).

```sh
python tools/build_catalog.py HeroSkinTag.zip --dry-run
python tools/build_catalog.py HeroSkinTag.zip
```

Cũng nhận thư mục đã giải nén. Tệp đầu vào gồm hero.json, heroSkin.json, HeroSkinShop.json và Languages/VN_Garena_VN/*.txt. Công cụ chỉ đọc, không giải nén ra đĩa, không chỉnh ZIP, ghi đè data/catalog.js một cách nguyên tử sau khi kiểm tra hợp lệ. Kiểm tra thống kê và diff trước khi commit. --output cho phép xuất ra tệp thử nghiệm. Chỉ commit danh mục tối thiểu, không đưa toàn bộ dump game lên repo công khai.

Bản ghi nội bộ, chưa phát hành hoặc không còn ảnh CDN có thể vẫn xuất hiện. Cấu hình hiện tại lọc hero có tên, ID 100–599, loại placeholder [ex]; đây là heuristic theo phiên bản đầu vào, không phải danh sách phát hành chính thức. Nhãn "Mới" và tình trạng Ying được đánh dấu riêng theo snapshot hiện tại, không tự suy ra ngày phát hành khi nhập phiên bản mới.

## Kiến trúc

- index.html: giao diện.
- assets/styles.css: thiết kế responsive.
- assets/app.js: định tuyến hash, bộ lọc, danh mục và viewer.
- assets/image-loader.js: hàng đợi tối đa bốn tác vụ, timeout, retry timeout, hủy khi đổi danh mục.
- data/catalog.js: dữ liệu sinh tự động.
- data/compatibility.js: tên ảnh CDN dự phòng, ưu tiên tên trong cấu hình.
- tools/build_catalog.py: chuyển đổi ZIP hoặc thư mục.

## Nguồn và phạm vi

Dự án được viết độc lập để phục vụ cùng nhu cầu tra cứu với [AOV image của Ron AOV](https://github.com/ronaov/aov-image), được tham khảo về tính năng và một số tên tệp CDN lịch sử. Không phải fork và không nhận là tác giả của website tham khảo. 18 cặp URL thường/ngoại lệ đã trả chữ ký JPEG trong phép thử; chưa đối chiếu nội dung hình ảnh để khẳng định chúng giống nhau.

Danh mục được dựng từ HeroSkinTag.zip do chủ dự án cung cấp (MD5 53f7eb71f67473654b5620db9105cdfc). Ảnh và tag thuộc các chủ thể quyền tương ứng, tải trực tiếp từ CDN Garena; một số ảnh dự phòng lấy từ Học viện Tướng/Skin chính thức. Không phân phối lại ảnh gốc hoặc bộ dump. CDN tag từng trả HTTP 403 từ môi trường kiểm thử; không có cơ chế vượt kiểm soát truy cập. Không phải website chính thức của Garena.

## Kiểm định

Importer chạy hai lần trên ZIP thật: 131 hero, 1535 skin, 1358 skin có tên, 1125 tên tệp tag; kết quả giống hệt từng byte. SHA-256 catalog.js từ lần chạy: f48b9c8aedc4e55ea350ac08388dbb0a11f9e5d28eac745fe9b2013bd0bc127a. Kiểm tra cú pháp JS và liên kết DOM được thực hiện; cần kiểm thử trực tiếp trên trình duyệt và mạng người dùng để đánh giá tốc độ, tag và chất lượng hình ảnh.

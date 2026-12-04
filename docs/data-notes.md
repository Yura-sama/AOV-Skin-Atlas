# Data notes

## Snapshot hiện tại

- Input: HeroSkinTag.zip
- MD5: `53f7eb71f67473654b5620db9105cdfc`
- Locale: VN_Garena_VN
- 131 hero, 1.535 skin, 1.358 tên skin, 1.125 tên file tag.
- SHA-256 của catalog từ lần build kiểm thử: `f48b9c8aedc4e55ea350ac08388dbb0a11f9e5d28eac745fe9b2013bd0bc127a`

Chạy importer hai lần cho cùng kết quả. Đây là số liệu của snapshot, không phải số skin đã ra mắt.

## File nào làm gì?

| File | Nội dung |
| --- | --- |
| assets/app.js | UI, tìm kiếm, danh mục |
| assets/image-loader.js | Queue 4 tác vụ, timeout, retry và hủy khi đổi tướng |
| data/catalog.js | Danh mục sinh từ game data |
| data/compatibility.js | Tên file ảnh dự phòng |
| tools/build_catalog.py | Build data từ ZIP hoặc thư mục |

Importer lọc hero có tên, ID 100–599, bỏ placeholder [ex]. Cách lọc này có thể cần sửa ở bản game sau. Ying chưa xác minh phát hành. Nhãn Mới được đặt theo snapshot, chưa tự so sánh các phiên bản.

Importer đọc ZIP mà không giải nén ra đĩa, kiểm tra cấu trúc và ID trùng, rồi thay file output theo kiểu atomic. Dùng `--output` nếu muốn xuất riêng.

## Nguồn

- Game data: bộ HeroSkinTag.zip do chủ repo cung cấp. Repo chỉ chứa danh mục cần dùng, không chứa dump gốc.
- Ảnh/tag: CDN Garena; một số ảnh dự phòng từ [Học viện Tướng/Skin](https://lienquan.garena.vn/hoc-vien/tuong-skin/).
- Tham khảo tính năng và tên file CDN cũ từ [AOV image](https://github.com/ronaov/aov-image). Atlas có mã nguồn và cách tổ chức riêng, không phải fork.

18 cặp URL ảnh thường/ngoại lệ từng trả chữ ký JPEG hợp lệ. Chưa đối chiếu artwork của từng cặp. CDN tag từng trả HTTP 403; không thể khẳng định tag không tồn tại chỉ vì trình duyệt không tải được.

Đã kiểm tra cú pháp JS và ID của DOM. Chưa đo hiệu năng đầy đủ trên trình duyệt/thiết bị người dùng.

# AOV Skin Atlas

Một web nhỏ để tra ID tướng, ID skin và lấy link ảnh Liên Quân. Có cả tên skin và tag nếu trong data có thông tin.

**[Vào web](https://yura-sama.github.io/AOV-Skin-Atlas/)**

Tìm tướng bằng tên hoặc ID rồi chọn skin. Bấm vào ảnh để xem ảnh gốc hoặc copy link. Nếu không thấy skin cần tìm, dùng nút **Dò thêm skin**.

Ảnh hoặc tag không hiện thì thử tải lại. Có những file CDN không trả về dù ID vẫn có trong game.

## Update data

Cần Python 3.9 trở lên, không phải cài thêm package.

```sh
python tools/build_catalog.py HeroSkinTag.zip
```

Dùng ZIP hoặc thư mục có ba file `hero.json`, `heroSkin.json`, `HeroSkinShop.json` và thư mục `Languages`.

Muốn xem số liệu trước khi update thì thêm `--dry-run`. Kết quả nằm ở `data/catalog.js`. Kiểm tra diff rồi commit file này là được, không cần upload cả ZIP.

## Awaken

Mục Awaken có ID, tên PNG và tag theo từng mốc. Chọn **Thêm ảnh PNG** để xem ảnh trích từ game (chỉ trong phiên hiện tại). Cập nhật data:

```sh
python tools/build_awaken.py SkinWakeCondition.json AwakenCondition.json
```

## Chạy local

Tải repo về, mở `index.html` bằng trình duyệt. Cần mạng để tải ảnh. Nếu host trên GitHub Pages thì chọn nhánh `main`, thư mục `/(root)`.

[Chi tiết data và nguồn ảnh](docs/data-notes.md)

Fan tool, không phải web chính thức của Garena. Ảnh và tag thuộc về chủ sở hữu tương ứng.

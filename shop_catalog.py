"""服务端收藏品目录。价格以铜钱计。"""

SHOP_ITEMS = {
    item["id"]: item
    for item in (
        {"id": "bronze-tally", "chapterId": "ch1", "name": "玉牙璧",
         "price": 10, "note": "玉璧外缘作齿状，中央有圆孔。",
         "image": "/assets/items/jade-toothed-disc.webp"},
        {"id": "oracle-bone-rubbing", "chapterId": "ch1", "name": "青玉蟠龙",
         "price": 20, "note": "青玉雕成盘曲的龙形。",
         "image": "/assets/items/jade-dragon.webp"},
        {"id": "bamboo-slip-notes", "chapterId": "ch1", "name": "龙凤玉佩",
         "price": 35, "note": "一件组合龙凤纹样的玉佩。",
         "image": "/assets/items/dragon-phoenix-pendant.webp"},
        {"id": "jade-compass-pendant", "chapterId": "ch1", "name": "绿松石铜牌饰",
         "price": 55, "note": "铜质牌饰嵌有绿松石，形成细密纹样。",
         "image": "/assets/items/turquoise-bronze-plaque.webp"},
        {"id": "pottery-kiln-lamp", "chapterId": "ch1", "name": "司母辛方鼎",
         "price": 80, "note": "方腹四足的青铜礼器，内有「司母辛」铭文。",
         "image": "/assets/items/simuxin-ding.webp"},
    )
}

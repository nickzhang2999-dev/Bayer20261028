"""Read the supplied workbook without modifying it. Developer-only extraction."""
import argparse
import hashlib
import json
from pathlib import Path

import openpyxl


def extract(path):
    workbook = openpyxl.load_workbook(path, data_only=True)
    items = []
    for sheet in workbook:
        if sheet.title in ("报价单", "分类统计", "埋点"):
            continue
        merged = {}
        for area in sheet.merged_cells.ranges:
            value = sheet.cell(area.min_row, area.min_col).value
            for row in range(area.min_row, area.max_row + 1):
                for col in range(area.min_col, area.max_col + 1):
                    merged[row, col] = value
        headers = [cell.value for cell in sheet[1]]
        start = 2
        if sheet.title == "风控策略":
            headers = ["分类", "二级分类", "功能/数据对象/接口名称", "需求说明", "标准产品是否满足", "详细评估", "开发人天"]
            start = 1
        for row in range(start, sheet.max_row + 1):
            values = [merged.get((row, col), sheet.cell(row, col).value) for col in range(1, len(headers) + 1)]
            record = dict(zip(headers, values))
            name, description = record.get("功能/数据对象/接口名称"), record.get("需求说明")
            if not (name or description or record.get("编号") or record.get("需求简称")):
                continue
            def text(key):
                value = record.get(key)
                return "" if value is None else str(value)
            items.append(dict(id=f"{sheet.title}:{row}", number=text("编号"), module=sheet.title,
                              category=text("分类"), group=text("分类") or "未分类", shortName=text("需求简称"), sub=text("二级分类"), name=text("功能/数据对象/接口名称"),
                              description=text("需求说明"), row=row, standard=text("标准产品是否满足"),
                              evaluation=text("详细评估"), effort=text("开发人天"), owner="", po="",
                              planned="", released="", featureStatus="", acceptance="未验收", feedback=""))
    return dict(source=path.name, sha256=hashlib.sha256(path.read_bytes()).hexdigest(), items=items,
                excludedDuplicate="本次以附件中的需求汇总表为准，不合并旧版条目")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    catalog = extract(args.workbook)
    args.output.write_text("window.ACCEPTANCE_CATALOG=" + json.dumps(catalog, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"Extracted {len(catalog['items'])} records; original workbook unchanged.")

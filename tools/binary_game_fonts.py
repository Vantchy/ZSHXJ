#!/usr/bin/env python3
"""在本地补齐已有字体子集，不下载或分发字体。开发工具依赖 fonttools[woff]。"""
from pathlib import Path
import argparse
import io
import unicodedata

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent

def chars(s):
    return {ord(c) for c in s if not c.isspace() and not unicodedata.category(c).startswith('C')}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--seal-source',type=Path,help='团队持有的完整 MeiRen Zhuan 字体')
    p.add_argument('--button-source',type=Path,help='团队持有的完整朝华字体，350 静态版或支持 350 的可变版')
    p.add_argument('--seal-charset',type=Path,help='项目现有篆书纯字符字集文件')
    p.add_argument('--button-charset',type=Path,help='项目现有朝华纯字符字集文件')
    p.add_argument('--apply',action='store_true',help='校验全部通过后才更新字集及 woff2；否则仅审计')
    a=p.parse_args()
    try:
        from fontTools.ttLib import TTFont
        from fontTools import subset
        from fontTools.varLib.instancer import instantiateVariableFont
    except ImportError:
        p.error('缺少开发期依赖：python -m pip install "fonttools[woff]"')
    jobs=[
        ('篆书',ROOT/'public/fonts/meirenzhuan.woff2', HERE/'binary_game_seal_chars.txt',
         a.seal_source,a.seal_charset,None),
        ('朝华',ROOT/'public/fonts/zhaohua-typewriter.woff2', HERE/'binary_game_button_chars.txt',
         a.button_source,a.button_charset,350),
    ]
    outputs=[]
    missing_jobs=[]
    for name,target,add,source,charset,weight in jobs:
        required=chars(add.read_text(encoding='utf-8'))
        oldfont=TTFont(target)
        old=set(oldfont.getBestCmap())
        missing=required-old
        print(f'{name}：新增界面用字 {len(required)}，当前子集缺 {len(missing)}：'
              + ''.join(map(chr,sorted(missing))))
        if missing: missing_jobs.append(name)
        if not a.apply: continue
        if charset is None or not charset.is_file():
            p.error(f'{name}：请指定项目原有纯字符字集文件。不得猜测文件名。')
        charset_text=charset.read_text(encoding='utf-8')
        charset_missing=required-chars(charset_text)
        updated=charset_text
        if charset_missing:
            updated=charset_text.rstrip('\n')+'\n'+''.join(map(chr,sorted(charset_missing)))+'\n'
        outputs.append((charset,updated.encode('utf-8')))
        if not missing:
            if weight is not None:
                if 'fvar' in oldfont:
                    p.error(f'{name}：现有子集为可变字体；请提供 350 原字库并通过项目原流程固定字重。')
                if oldfont['OS/2'].usWeightClass != weight:
                    p.error(f'{name}：现有字体字重不是 {weight}，请核实原字库。')
            continue
        if source is None or not source.is_file():
            p.error(f'{name}：缺字，需要团队持有的完整原字库。')
        font=TTFont(source)
        if weight is not None:
            if 'fvar' in font:
                axes={x.axisTag:x for x in font['fvar'].axes}
                if 'wght' not in axes or not axes['wght'].minValue<=weight<=axes['wght'].maxValue:
                    p.error('朝华原字库不支持 350 字重。')
                locations={axis.axisTag:(weight if axis.axisTag=='wght' else axis.defaultValue) for axis in font['fvar'].axes}
                font=instantiateVariableFont(font,locations,inplace=True)
            if font['OS/2'].usWeightClass!=weight:
                p.error(f'朝华原字库 OS/2 字重为 {font["OS/2"].usWeightClass}，需要真实 350 版。')
        all_chars=old|required|chars(charset_text)
        absent=all_chars-set(font.getBestCmap())
        if absent:
            p.error(f'{name} 原字库缺少既有或新增字形：'+''.join(map(chr,sorted(absent))))
        opts=subset.Options()
        opts.flavor='woff2'
        opts.layout_features=['*']
        sub=subset.Subsetter(options=opts)
        sub.populate(unicodes=all_chars)
        sub.subset(font)
        font.flavor='woff2'
        buf=io.BytesIO();font.save(buf)
        verified=TTFont(io.BytesIO(buf.getvalue()))
        if all_chars-set(verified.getBestCmap()):
            p.error(f'{name}：重建子集校验失败。')
        if weight is not None and verified['OS/2'].usWeightClass!=weight:
            p.error('朝华输出字重校验失败。')
        outputs.append((target,buf.getvalue()))
    if a.apply:
        if len({path.resolve() for path,_ in outputs})!=len(outputs):
            p.error('两份字集指向同一文件。若仓库共用字集，请先按项目流程合并新增字。')
        for path,data in outputs:
            path.write_bytes(data)
        print('字集与缺字子集更新完成。请检查 git diff，并实机核对字体。')
        return 0
    return int(bool(missing_jobs))
if __name__=='__main__':
    raise SystemExit(main())

"""Rebuild the static training fixture. No imported or production records."""
from datetime import datetime, timedelta
import json
from pathlib import Path

SITES = ["北岭", "清源", "江畔", "高桥", "云峰", "南湾", "东浦", "石门", "西泽", "锦湖"]
JOBS = [
    ("主变区", "主变高压侧套管红外复测", "主变", "复核上次测温记录，补充三相热像和环境温度。"),
    ("开关场", "断路器储能指示核对", "断路器", "核对现场指示与后台信号，记录异常时间。"),
    ("继保室", "保护屏告警灯巡查", "保护屏", "比对值班日志，记录告警灯编号和状态。"),
    ("电缆层", "电缆沟防火封堵检查", "电缆沟", "按分区核对封堵完整性，标记松动位置。"),
    ("电容器区", "并联电容器外观复核", "电容器组", "核对铭牌并记录外壳有无变形或渗漏。"),
    ("蓄电池室", "直流电源监测记录核查", "直流屏", "核对监测终端与交接记录的差异。"),
    ("站用电室", "站用变通风口积尘排查", "站用变", "记录积尘范围和风机运行指示。"),
    ("母线区", "绝缘子表面污损巡检", "母线", "对照上周照片标注污损变化，补充全景。"),
    ("控制室", "远动通道时钟偏差复查", "远动屏", "记录显示时差及设备告警历史。"),
]


def records():
    for n in range(90):
        site = SITES[(n * 3) % 10]
        zone, title, asset, description = JOBS[n % 9]
        due = datetime(2026, 12, 27, 9) + timedelta(minutes=45*n)
        yield dict(id=90-n, title=f"{1+n%3}号{title}", station=site+"变电站",
                   zone=zone, region=["北区","东区","南区","西区"][(n+n//10)%4],
                   priority=["紧急","常规","重要","常规","重要","常规","常规"][n%7],
                   status=["进行中","待处理","已完成","待处理","进行中","已完成","待处理","已完成"][(n+n//9)%8],
                   assignee=["陈一","苏遥","林舟","周宁","方禾"][(n+n//5)%5],
                   asset=f"{110 if n%3 else 220} kV · {asset} {1+n%3:02}",
                   due=due.isoformat(timespec="minutes"), description=description,
                   checklist=["核对巡检区域与设备编号", description, "附现场记录，提交值班负责人复核"],
                   history=[{"time":(due-timedelta(hours=12)).isoformat(timespec="minutes"),
                             "text":"计划班组生成周期巡检工单"},
                            {"time":(due-timedelta(hours=6)).isoformat(timespec="minutes"),
                             "text":"值班人员确认设备台账与巡检范围"}],
                   note="", archived=0)


if __name__ == "__main__":
    Path(__file__).with_name("seed.json").write_text(
        json.dumps(list(records()), ensure_ascii=False, indent=2)+"\n", encoding="utf-8", newline="\n")

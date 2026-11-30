# 沙盒执行与结果提交

> 结果结构（`schema_version=2`、`input_refs`、`metrics` 等字段）由宿主 `modeling.validate_result` 统一校验，本包不重复声明契约。以下只说明使用方式。

## 执行环境

- 代码与输入候选保存在当前 write_prefix；每轮独立，不继承 Python 内存或后台进程。
- 命令仅在容器内运行，`timeout=0` 仍受服务上限限制；Docker 不可用时失败，不回退宿主。
- 授权证据投影在 `/workspace/evidence/<dispatch_id>/`，pointer 指向原始记录的 `raw.structured`（若有）否则 `raw`。
- 唯一可写目录是 `$RC_OUTPUT_DIR`；`/workspace/tasks` 为只读快照。

## 结果写入

- 结果写入 `$RC_OUTPUT_DIR/result.json`，只输出有限十进制字符串，禁止 NaN / Infinity。
- 必填键：`schema_version`、`input_refs`、`metrics`、`charts`、`assumptions`、`checks`、`limitations`；缺任一项或指标缺 `key`/`value` 会被宿主拒绝。
- 中间计算保留 Decimal 全精度，仅在展示时按 `display_precision` 舍入；不得用已显示值继续计算。
- `metric.input_keys` 按公式顺序引用本执行输入或前序指标，不得前向或循环依赖。

## 图表

- 图表目录：`chart.json`、`data.json`、`chart.png`；ECharts 另加 `option.json`，可选 `chart.svg`。
- `result.json` 的 `charts` 只放图表清单的相对路径字符串，不放 `render()` 返回的字典。

## 提交

- 优先调用 `submit_analysis(candidate)` 直接提交结论与正式指标 ID，宿主自动构造最终结果，无需模型重复输出 JSON。
- `save_analysis(candidate_path)` 只做独立校验与保存，不代表批准。
- 相同调用身份不会重跑；状态不明时停止并上报，不自行重试。
- 执行成功但登记失败时，可从不可变输出恢复登记，不重新计算。

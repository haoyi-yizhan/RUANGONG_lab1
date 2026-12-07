# 第二款独立静态分析工具：Biome

用途：保留ESLint、大模型、esverify主方案，同时提供任务书“形式化工具因项目语言/特性无法适用时，另选一款静态分析工具”的备用路径。这里不声称老师已接受某种验证方式；提交材料可分别展示两款静态工具，esverify结果也继续保留。

工具版本：@biomejs/biome 2.6.10，锁定于lab4/package-lock.json。Biome有独立解析器和规则实现，不是ESLint插件。运行本机命令行，不调用在线扫描服务，不上传源码。

## 扫描范围与配置

配置在lab4/biome.json。只运行lint，关闭formatter和assist，不使用--write。以preset:none为起点显式开启9条规则：

| 规则组 | 规则 |
|---|---|
| correctness | noUndeclaredVariables、noUnreachable、noConstantCondition、noUnsafeFinally、noUnreachableSuper |
| suspicious | noDuplicateObjectKeys、noSelfCompare、noDoubleEquals |
| security | noGlobalEval |

这些规则覆盖未声明变量、控制流、重复键、比较和eval策略；不是Biome全部规则。选择规则的原因是聚焦代码正确性和安全性，避免格式化规则与现有Prettier约定混合。

实际检查lab3/src、public/app.js、scripts、tests和eslint.config.mjs，共23个JavaScript文件。与既有ESLint脚本扫描的22文件范围略有差别（本脚本显式纳入配置文件），结果不把文件数差异当成检测能力差异。summary.json保存文件清单与SHA-256。

## 复现

在lab4执行：

```powershell
npm.cmd ci
node scripts/biome-analysis.mjs
```

脚本运行真实项目扫描，再分析独立故障/对照样例并执行JavaScript断言。正式源码不修改。供检查的临时.js放在忽略的.tools/biome-fixtures，材料副本以.js.txt保存，防止被其他源码扫描误当运行项目。

原始JSON由Biome的--reporter=json输出，没有把文字总结冒充工具报告。环境绝对路径经redactOutput替换；规则消息、行列、退出码和样例行为保留。

## 真实项目结果

当前选定23文件，errors=0、warnings=0、changed=0。只表示上述9规则对当前输入没有告警，不表示所有业务规则正确。日志在project.json，汇总在summary.json。

## 主动植入/对照样例与真误报

从样例报告中选4项，不超过任务书每工具5项上限。样例独立于生产代码，不能说发现了3个当前项目的新缺陷。

| 样例 | 工具报告 | 实际执行与判断 |
|---|---|---|
| 余票计算中的occupied拼成occupiedSeats | noUndeclaredVariables | 执行抛ReferenceError，TP |
| 状态比较state==1 | noDoubleEquals | true被判断等于1；相对指定数值状态含义是类型混淆，TP |
| 对象重复refundCents键，后写0 | noDuplicateObjectKeys | 原应全退10000分却得到0，TP |
| eval("2 + 2")固定常量 | noGlobalEval | 执行结果4，无用户输入路径，不能据此确认代码注入；相对注入漏洞目标是非缺陷告警 |

最后一项的eval规则报告本身正确，不是工具看错语法，也不建议在项目推广eval。false_positive.json以“相对目标性质”的口径记录，不把它说成已证明工具普遍误报。

本次选中报告TP3、FP1，FP/(TP+FP)=25%。它是小样本且包含策略告警，不代表总体准确率、严格FPR或与ESLint的可比排名。

## 漏报检查

对tier.name无前置空值校验的样例，传null实际抛TypeError，但选定规则没有报告。这个结果在null-input-blind-spot.json和summary.json，属于检测范围内未覆盖的运行时问题，不算误报或“通过即可证明安全”。

## 如何用于课程说明

可以写：“项目采用ESLint与Biome两款独立静态分析工具，并保留esverify的受限JS函数形式化验证。考虑到整项目语言特性与库支持的局限，Biome作为任务书所允许的补充静态分析路径；其扫描、配置、植入复核和真误报记录完整提供。”

不要写：“使用Biome完成了形式化证明”或“老师保证接受此组合”。

参考： https://biomejs.dev/linter/ ， https://biomejs.dev/linter/rules/no-undeclared-variables/ ， https://biomejs.dev/linter/rules/no-double-equals/ ， https://biomejs.dev/linter/rules/no-duplicate-object-keys/ ， https://biomejs.dev/linter/rules/no-global-eval/ 。实际配置字段和规则说明同时由已安装2.6.10的schema及biome explain命令核对。

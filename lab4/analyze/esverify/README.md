# 主要形式化验证：esverify

工具：esverify 0.26.6，独立Z3 4.6.0；全部本地求解，remote:false。输入由当前 `lab3/src/trading.mjs` 的refundQuote自动提取并添加requires/ensures，不上传源代码。

## 复现

在仓库根目录安装lab3、lab4的锁文件依赖。随后进入lab4：

```powershell
python scripts/setup-esverify.py
npm.cmd run formal
```

setup脚本下载官方Windows x64求解器、核对固定SHA-256，再对esverify输出解析器做CRLF兼容处理；该修改不改变验证规则。下载地址及摘要均在脚本内。重新npm ci后应重新setup。临时二进制在忽略的 `.tools/`，不提交。

2026年12月7日首次线上运行在求解器启动时报0xC0000135（缺失DLL），尚未执行验证。初版脚本遗漏了官方包内的Visual C++ 2012/OpenMP运行库，本地系统已有这些库而掩盖问题。修正后同时提取z3.exe、libz3.dll、msvcp110.dll、msvcr110.dll、vcomp110.dll，并将运行库放在可执行文件旁；无需安装全局运行库。修正是否解决线上问题仍需新提交的实际Actions运行确认。

## 源码对应与规约

提取真实方法，改成独立函数；this.now()改显式now参数；DAY换同值毫秒常量；移除仅用于显示的reason；Math.floor改Math.trunc。被截断的金额表达式在前置条件内始终非负，floor与trunc相等。没有更改运行项目的原方法。

前置条件：订单对象、字符串状态、布尔全退标志，实付1～100000000整数分，时间为0～2100000000000整数毫秒。后置条件：返回对象；退款允许性与状态/时间一致；金额范围与守恒；正确费率；手续费满足四舍五入到分的上下界。

转换与原函数的比较共6008组：5000组生成输入，1008组9种状态×2种全退标志×7种金额×8种时间边界。只比较allowed、percent、feeCents、refundCents，不验证reason。

## 结果和判定

正确版本30/30验证条件verified；退款加号、三天边界两个植入版本各有1项incorrect，另29项verified。incorrect不是工具崩溃，是反例的JavaScript重放违反断言。脚本另用相同具体参数调用变异函数与真实原函数，确认actualMismatch:true。

result.json保存规约结果、源码SHA-256、转换数量、反例与重放。cases/保存3份参与正式检查的输入。smt/保存90对SMT输入和Z3原始输出。true_positive.json收录2个已重放缺陷；false_positive.json为空，不虚构误报。

30是工具生成的验证条件数量，包括类型、字段与业务性质，不是30个测试输入。验证受工具数值模型和写明假设限制，不证明整个JS/SQLite/HTTP系统、所有IEEE754特殊值或输入验证器。

## 兼容性限制

esverify研究原型不支持原项目完整ESM模块、原模板字符串，内置数学模型不含Math.floor。实际尝试的原始失败记录只留在仓库外本地试验目录，不把unsupported/unexpected当项目缺陷或通过。

原Python Z3手写模型保存在analyze/Z3及scripts/formal.py，作为补充实验，不计为第四种独立主工具，也不将简化模型反例外推为实际系统超售。

来源：https://github.com/levjj/esverify ，https://github.com/Z3Prover/z3/releases/tag/z3-4.6.0 。

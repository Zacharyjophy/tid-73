# TID-73 · 以太潮汐发行协议
协议名 TID-73，首发资产 TIDE。每个注册表构造时发行唯一 TIDE 系列。任何地址都可在同一注册表发行第二个及后续资产。唯一身份由链 ID、注册表和具体资产合约地址确定；同名仿制注册表不具正本身份。

## 发行和单位
73 潮 × 每潮 128 份 × 每份 1,000 TIDE = 上限 9,344,000 TIDE。首发零预铸、零协议铸造价、零小数位。未开采和未兑换的份额不计入 ERC-20 totalSupply。矿工赢得一份由 Lamport 一次性公钥承诺控制的兑换权，可以出售整份，或签名一次把它兑换成指定地址的同质化余额。兑换后该位永久消耗。ERC-20 余额可以拆分转账，其保护取决于持有人钱包。普通 EOA 的签名没有继承 Lamport 的抗量子属性。

其他发行人选择 3–8 位大写 ASCII 字母代号、每份奖励和可选固定铸造价；当前标准统一使用相同的潮数、时序、线性难度及验证器。注册表内代号不可重复。issue(ticker,reward) 免费；issuePaid(ticker,reward,priceWei) 的 priceWei 是参与者每份成功认领的公开价格。发行注册本身无协议收费。付费认领按 floor(priceWei/20) 记入部署时固定的协议金库，余款归发行人。Gas 单独支付，失败交易不产生协议收入。客户端读取价格、费用和收款方；付费资产必须显式设置 TID_ACCEPT_MINT_WEI。项目不能截取 Ethereum base fee 或 priority fee。

## CLI 实验
按 README 安装并运行 npm start；另一个终端运行：
~~~powershell
node client.mjs issue WAVE 250
$env:TID_ASSET='WAVE'
node client.mjs mine 0,1
node client.mjs redeem 0 <自己的以太坊地址>
~~~
付费发行举例：node client.mjs issue WAVE 250 1000，单位 wei。空的 TID_ASSET 默认 TIDE。网页市场目前展示 TIDE 整份报价。其他系列通过 CLI 选定。当前网络为本地内存/本地数据库实验，公共注册表尚未部署。

## 十卡同一受益人
运行 node client.mjs prepare 0，由所有者机器生成并保留一次性密钥。将生成目录内公开的 jobs.json 分发给十台设备。每台执行 python miner.py mine --jobs jobs.json --lanes 10 --lane N（N 各取 0 至 9），输出 JSON 至 proof.json。每台独立执行四段搜索，使用互不重叠的 nonce 区间。协调者将第一份完整有效结果交给 node client.mjs submit <owners.json路径> <proof.json路径>。不需要分发 .key 文件。各设备向同一根承诺挖矿。独立搜索时，一台在时间 t 内完成四段的概率为 p，十台至少有一台完成的概率为 1-(1-p)^10。当前没有逐段共享获胜结果和自动停止其他九台的调度器。要提升多份产出，也可以让每台挖不同叶位，再兑换到同一个 ETH 地址。

## 合约验收
四段依次验证，挑战绑定 chainId、资产合约、潮次锚、叶位和所有权承诺。其他人可以代付和转发，但不能更换所有者。服务端不执行候选搜索。具有足够算力的 AI、CPU 或 ASIC 可以算出有效解；强制本机特定 GPU 的生产证明器尚未接入。单显卡批量求出的 1000 份有效证明在本地 EVM 竞争同一位，验收为 1 次成功、999 次回滚。npm test 还覆盖他人发币、代号冲突、跨资产重放、兑换重放、篡改收款人、ERC-20 转账、付费拆分及时间边界。市场按资产分别记账。

import google from './assets/google.png'
import nvidia from './assets/nvidia.svg'
import apple from './assets/apple.png'
import amazon from './assets/amazon.png'
import meta from './assets/meta.png'
import tesla from './assets/tesla.png'
import invesco from './assets/invesco.png'
import ishares from './assets/ishares.png'
import spFunds from './assets/sp-funds.png'

const logos = new Map([
  ['GOOG',google], ['GOOGL',google], ['NVDA',nvidia], ['AAPL',apple],
  ['AMZN',amazon], ['META',meta], ['TSLA',tesla], ['QQQ',invesco],
  ['ISDW',ishares], ['ISDU',ishares], ['ISDE',ishares], ['IGLN',ishares], ['SPTE',spFunds],
])

export default function StockMark({ ticker, size = 34 }) {
  const logo = logos.get(ticker)
  return <span aria-hidden="true" className="stock-mark" style={{width:size,height:size}}>
    {logo ? <img src={logo} alt=""/> : ticker === 'MSFT'
      ? <i className="m-symbol" data-symbol="MSFT"/>
      : ticker.slice(0,1)}
  </span>
}

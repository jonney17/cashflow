
import { Injectable, signal, computed, effect } from '@angular/core';

export type PaymentMethod = 'cash' | 'transfer' | 'cod' | 'debt' | 'n/a';
export type FilterMode = 'day' | 'month' | 'year';

export interface Transaction {
  id: string;
  code: string; // Readable 6-digit code (e.g., "839201")
  date: string; // ISO string
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  paymentMethod?: PaymentMethod;
}

@Injectable({
  providedIn: 'root'
})
export class StorageService {
  // Main Data State
  readonly transactions = signal<Transaction[]>([]);

  // Filter State
  readonly filterMode = signal<FilterMode>('day');
  readonly selectedDate = signal<Date>(new Date());

  // --- FILTERED COMPUTED SIGNALS ---

  // 1. Transactions filtered by Date
  readonly filteredTransactions = computed(() => {
    const all = this.transactions();
    const mode = this.filterMode();
    const current = this.selectedDate();
    
    return all.filter(t => {
        const tDate = new Date(t.date);
        
        // Year check is always required
        const sameYear = tDate.getFullYear() === current.getFullYear();
        if (mode === 'year') return sameYear;

        // Month check
        const sameMonth = tDate.getMonth() === current.getMonth();
        if (mode === 'month') return sameYear && sameMonth;

        // Day check
        const sameDay = tDate.getDate() === current.getDate();
        if (mode === 'day') return sameYear && sameMonth && sameDay;

        return true;
    });
  });

  // 2. Stats for the SELECTED PERIOD
  
  readonly periodIncome = computed(() => 
    this.filteredTransactions()
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  readonly periodExpense = computed(() => 
    this.filteredTransactions()
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  // Profit/Net flow for the period (Thu - Chi trong kỳ)
  readonly periodProfit = computed(() => 
    this.periodIncome() - this.periodExpense()
  );

  readonly periodPending = computed(() => 
    this.filteredTransactions()
      .filter(t => t.type === 'income' && (t.paymentMethod === 'cod' || t.paymentMethod === 'debt'))
      .reduce((sum, t) => sum + t.amount, 0)
  );

  // --- GLOBAL (LIFETIME) COMPUTED SIGNALS ---

  // Total Real Cash Balance (Wallet) - Available to spend
  readonly lifetimeBalance = computed(() => {
    const all = this.transactions();
    const realIncome = all
      .filter(t => t.type === 'income' && (t.paymentMethod === 'cash' || t.paymentMethod === 'transfer' || !t.paymentMethod))
      .reduce((sum, t) => sum + t.amount, 0);
    
    const totalExpense = all
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    
    return realIncome - totalExpense;
  });


  constructor() {
    this.loadFromStorage();
    
    // Auto-save effect
    effect(() => {
      const data = JSON.stringify(this.transactions());
      localStorage.setItem('mom_baby_transactions', data);
    });
  }

  private generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  private generateDummyData(): Transaction[] {
    const transactions: Transaction[] = [];
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    // Get number of days in current month
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const incomeDescriptions = [
        'Combo đi sinh VIP trọn gói', 'Máy hút sữa Medela Pump', 
        '2 thùng bỉm Merries + Sữa tắm', 'Ghế ăn dặm Hanbei + Yếm', 
        'Xe đẩy gấp gọn Vovo', 'Máy tiệt trùng UV sấy khô',
        'Sữa Meiji thanh 0-1 (5 hộp)', 'Vitamin D3K2 + Men vi sinh', 
        'Khách thanh toán nợ cũ', 'Combo quần áo sơ sinh Nous'
    ];

    const expenseDescriptions = [
        'Nhập lô hàng bỉm Nhật (đợt 1)', 'Tiền điện cửa hàng tháng này', 
        'Trả lương nhân viên part-time', 'Mua túi bóng, băng dính', 
        'Chi phí chạy quảng cáo Facebook', 'Nhập bổ sung sữa (ít)', 
        'Tiền nước + Internet'
    ];

    const methods: PaymentMethod[] = ['cash', 'transfer', 'cod', 'debt'];
    const categoriesIncome = ['Bán hàng', 'Bán hàng', 'Bán hàng', 'Khác'];
    const categoriesExpense = ['Nhập hàng', 'Điện nước', 'Lương', 'Marketing', 'Tiền nhà'];

    // Create ~50 transactions distributed across the month
    for (let i = 0; i < 50; i++) {
        const day = Math.floor(Math.random() * daysInMonth) + 1;
        const hour = 8 + Math.floor(Math.random() * 13); // 08:00 - 21:00
        const minute = Math.floor(Math.random() * 60);
        
        const date = new Date(year, month, day, hour, minute);
        
        // Ensure date is not in future if month is current month
        if (date > now) continue;

        // Increase income probability to 70% to ensure positive profit
        const isIncome = Math.random() > 0.3; 

        let t: Transaction;

        if (isIncome) {
            // Income: 200k to 5M (Higher average value)
            const amount = (Math.floor(Math.random() * 48) + 2) * 100000; 
            t = {
                id: crypto.randomUUID(),
                code: this.generateCode(),
                date: date.toISOString(),
                description: incomeDescriptions[Math.floor(Math.random() * incomeDescriptions.length)],
                amount: amount,
                type: 'income',
                category: categoriesIncome[Math.floor(Math.random() * categoriesIncome.length)],
                paymentMethod: methods[Math.floor(Math.random() * methods.length)]
            };
        } else {
            // Expenses: 300k to 4M (Lower cap to avoid wiping out profit)
            const amount = (Math.floor(Math.random() * 37) + 3) * 100000;
            t = {
                id: crypto.randomUUID(),
                code: this.generateCode(),
                date: date.toISOString(),
                description: expenseDescriptions[Math.floor(Math.random() * expenseDescriptions.length)],
                amount: amount,
                type: 'expense',
                category: categoriesExpense[Math.floor(Math.random() * categoriesExpense.length)],
                paymentMethod: 'transfer' // Mostly transfer for business expenses
            };
        }
        transactions.push(t);
    }

    // Sort descending by date
    return transactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  private loadFromStorage() {
    const data = localStorage.getItem('mom_baby_transactions');
    if (data) {
      try {
        let loaded = JSON.parse(data);
        // Migration: Ensure all transactions have a code
        let hasChanges = false;
        loaded = loaded.map((t: any) => {
            if (!t.code) {
                hasChanges = true;
                return { ...t, code: this.generateCode() };
            }
            return t;
        });
        
        this.transactions.set(loaded);
        if (hasChanges) {
             localStorage.setItem('mom_baby_transactions', JSON.stringify(loaded));
        }

      } catch (e) {
        console.error("Failed to load data", e);
        this.transactions.set(this.generateDummyData());
      }
    } else {
      // Seed dummy data if nothing exists
      this.transactions.set(this.generateDummyData());
    }
  }

  // --- ACTIONS ---

  setFilterMode(mode: FilterMode) {
    this.filterMode.set(mode);
  }

  setSelectedDate(date: Date) {
    this.selectedDate.set(date);
  }

  navigateDate(direction: -1 | 1) {
    const current = new Date(this.selectedDate());
    const mode = this.filterMode();

    if (mode === 'day') {
        current.setDate(current.getDate() + direction);
    } else if (mode === 'month') {
        current.setMonth(current.getMonth() + direction);
    } else if (mode === 'year') {
        current.setFullYear(current.getFullYear() + direction);
    }
    
    this.selectedDate.set(current);
  }

  addTransaction(t: Omit<Transaction, 'id' | 'date' | 'code'>) {
    const newTransaction: Transaction = {
      ...t,
      id: crypto.randomUUID(),
      code: this.generateCode(),
      date: new Date().toISOString()
    };
    this.transactions.update(prev => [newTransaction, ...prev]);
  }

  updateTransaction(id: string, updates: Partial<Transaction>) {
    this.transactions.update(prev => prev.map(t => 
      t.id === id ? { ...t, ...updates } : t
    ));
  }

  findTransactionByCode(code: string): Transaction | undefined {
      return this.transactions().find(t => t.code === code);
  }

  deleteTransaction(id: string) {
    this.transactions.update(prev => prev.filter(t => t.id !== id));
  }
}

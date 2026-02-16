
import { Component, inject, signal, Pipe, PipeTransform, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { StorageService, PaymentMethod, Transaction, FilterMode } from './services/storage.service';
import { GeminiService } from './services/gemini.service';
import { ICONS } from './components/ui-icons';

@Pipe({
  name: 'sanitizer',
  standalone: true
})
export class SanitizerPipe implements PipeTransform {
  constructor(private sanitizer: DomSanitizer) {}
  transform(html: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, SanitizerPipe, DatePipe, DecimalPipe],
  templateUrl: './app.component.html'
})
export class AppComponent {
  storage = inject(StorageService);
  gemini = inject(GeminiService);
  fb = inject(FormBuilder);

  icons = ICONS;
  now = new Date();
  
  // UI State
  showModal = signal(false);
  editingId = signal<string | null>(null); // Track which ID is being edited
  isProcessingAi = signal(false);
  aiAdvice = signal<string>('');

  // Date Label Computed
  dateLabel = computed(() => {
    const date = this.storage.selectedDate();
    const mode = this.storage.filterMode();
    const today = new Date();

    if (mode === 'day') {
        if (date.toDateString() === today.toDateString()) return 'Hôm nay';
        return `Ngày ${date.getDate()}/${date.getMonth() + 1}`;
    }
    if (mode === 'month') {
        if (date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear()) return 'Tháng này';
        return `Tháng ${date.getMonth() + 1}/${date.getFullYear()}`;
    }
    if (mode === 'year') {
        return `Năm ${date.getFullYear()}`;
    }
    return '';
  });

  // Form
  form = this.fb.group({
    amount: [null as number | null, [Validators.required, Validators.min(1000)]],
    description: ['', Validators.required],
    type: ['income', Validators.required],
    category: ['Bán hàng', Validators.required],
    paymentMethod: ['cash' as PaymentMethod] 
  });

  // Filter Actions
  setFilter(mode: FilterMode) {
    this.storage.setFilterMode(mode);
  }

  prevPeriod() {
    this.storage.navigateDate(-1);
  }

  nextPeriod() {
    this.storage.navigateDate(1);
  }

  // Date Picker Helpers
  getCurrentDateStr(): string {
    const d = this.storage.selectedDate();
    const year = d.getFullYear();
    const month = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  onDateChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
        const [year, month, day] = val.split('-').map(Number);
        this.storage.setSelectedDate(new Date(year, month - 1, day));
    }
  }

  // Transaction Actions
  toggleAddModal() {
    this.showModal.update(v => !v);
    if (this.showModal()) {
        if (!this.editingId()) {
            this.form.reset({ 
                type: 'income', 
                category: 'Bán hàng',
                paymentMethod: 'cash'
            });
        }
    } else {
        this.editingId.set(null);
    }
  }

  openEditModal(item: Transaction, event?: Event) {
    if(event) event.stopPropagation();

    this.editingId.set(item.id);
    this.form.patchValue({
        amount: item.amount,
        description: item.description,
        type: item.type,
        category: item.category,
        paymentMethod: item.paymentMethod || 'cash'
    });
    this.showModal.set(true);
  }

  setType(type: string) {
    this.form.patchValue({ type });
    if (type === 'income') {
        this.form.patchValue({ category: 'Bán hàng', paymentMethod: 'cash' });
    } else {
        this.form.patchValue({ category: 'Nhập hàng', paymentMethod: 'transfer' });
    }
  }

  submitForm() {
    if (this.form.valid) {
      const formValue = this.form.value;
      const data = {
        amount: formValue.amount!,
        description: formValue.description!,
        type: formValue.type as 'income' | 'expense',
        category: formValue.category!,
        paymentMethod: formValue.paymentMethod as PaymentMethod
      };

      if (this.editingId()) {
        this.storage.updateTransaction(this.editingId()!, data);
      } else {
        this.storage.addTransaction(data);
      }
      
      this.toggleAddModal();
    }
  }

  deleteItem(id: string, event: Event) {
    event.stopPropagation();
    if (confirm('Bạn chắc chắn muốn xóa giao dịch này?')) {
      this.storage.deleteTransaction(id);
    }
  }

  async handleSmartSubmit(text: string) {
    if (!text.trim()) return;
    
    this.isProcessingAi.set(true);
    try {
      const result = await this.gemini.parseTransaction(text);
      if (result) {
        
        // Handle Update Status Intent
        if (result.action === 'update_status' && result.targetCode) {
            const existing = this.storage.findTransactionByCode(result.targetCode);
            if (existing) {
                // Update the payment method
                this.storage.updateTransaction(existing.id, {
                    paymentMethod: (result.paymentMethod || 'cash') as PaymentMethod
                });
                alert(`Đã cập nhật đơn hàng #${result.targetCode} thành thanh toán: ${this.getPaymentMethodLabel(result.paymentMethod)}`);
            } else {
                alert(`Không tìm thấy đơn hàng với mã #${result.targetCode}`);
            }
        } 
        // Handle Create Intent
        else {
            this.storage.addTransaction({
              amount: result.amount,
              description: result.description,
              type: result.type,
              category: result.category,
              paymentMethod: (result.paymentMethod || 'cash') as PaymentMethod
            });
        }
      } else {
        alert('Không thể nhận diện giao dịch. Vui lòng thử lại chi tiết hơn.');
      }
    } catch (e) {
      alert('Có lỗi xảy ra khi kết nối với AI.');
    } finally {
      this.isProcessingAi.set(false);
    }
  }

  async askAi() {
    // Only analyze the filtered transactions to make advice relevant to the selected period
    const transactions = this.storage.filteredTransactions(); 
    if (transactions.length === 0) {
        this.aiAdvice.set("Chưa có dữ liệu trong khoảng thời gian này để phân tích.");
        return;
    }

    const summary = JSON.stringify(transactions);
    
    this.aiAdvice.set(`Đang phân tích dữ liệu ${this.dateLabel()}...`);
    const advice = await this.gemini.getFinancialAdvice(summary);
    this.aiAdvice.set(advice);
  }

  getPaymentMethodLabel(method: string | undefined): string {
    switch(method) {
        case 'transfer': return 'Chuyển khoản';
        case 'cod': return 'Ship COD';
        case 'debt': return 'Ghi nợ';
        case 'cash': return 'Tiền mặt';
        default: return 'Tiền mặt';
    }
  }
}
